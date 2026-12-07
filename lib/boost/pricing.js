// lib/boost/pricing.js
//
// SERVER-SIDE, fully dynamic pricing. No price is ever hardcoded here or
// anywhere in the codebase. Every quote is computed fresh from live inputs,
// all owned by the database:
//
//   1. boost_services.rate_usd / min_qty / max_qty  - the provider's
//      current cost and limits (kept fresh by scripts/sync-provider-services.mjs)
//   2. app_settings.usd_to_ngn_rate                 - current exchange rate
//   3. app_settings.boost_markup_multiplier         - our default margin
//   4. app_settings.boost_markup_standard / _turbo  - OPTIONAL per-tier margin,
//                                                     set from the admin Boost tab
//   5. boost_price_overrides.price_per_1k_ngn       - OPTIONAL fixed selling price
//                                                     per 1,000 for one service,
//                                                     set from the admin Boost tab
//
// Automatic price:
//   price_ngn = ceil( rate_usd * quantity / 1000 * usd_to_ngn_rate * markup )
//   where markup = the tier's own markup if set, otherwise the default one.
//
// Custom price (when a boost_price_overrides row exists for the service):
//   price_ngn = ceil( price_per_1k_ngn * quantity / 1000 )
//
// The browser only ever sends a code + quantity. Everything about price,
// product name, and valid quantity range is decided here, never trusted
// from the client.

import { findService } from './catalog'

const validPositive = (n) => Number.isFinite(n) && n > 0

// The one place the price maths lives. The admin pricing page uses the same
// function, so what the admin sees is exactly what a customer is charged.
export function computePrice({ rateUsd, quantity, fxRate, markup, overridePer1k }) {
  if (validPositive(Number(overridePer1k))) {
    return Math.ceil((Number(overridePer1k) * quantity) / 1000)
  }
  const costUsd = (rateUsd * quantity) / 1000
  return Math.ceil(costUsd * fxRate * markup)
}

// Loads the pricing settings in one round trip.
// markup        - the default multiplier (required)
// tierMarkups   - { standard, turbo }: per-tier multipliers, each null if not set
export async function loadPricingSettings(admin) {
  const { data, error } = await admin
    .from('app_settings')
    .select('key, value')
    .in('key', ['usd_to_ngn_rate', 'boost_markup_multiplier', 'boost_markup_standard', 'boost_markup_turbo'])

  if (error) return { ok: false, message: 'Could not load pricing settings' }

  const map = Object.fromEntries((data || []).map(r => [r.key, r.value]))
  const fxRate = Number(map.usd_to_ngn_rate)
  const markup = Number(map.boost_markup_multiplier)

  if (!Number.isFinite(fxRate) || fxRate <= 0) {
    return { ok: false, message: 'Exchange rate is not configured' }
  }
  if (!Number.isFinite(markup) || markup <= 0) {
    return { ok: false, message: 'Markup multiplier is not configured' }
  }

  const tierValue = (v) => {
    const n = Number(v)
    return v !== undefined && v !== null && v !== '' && validPositive(n) ? n : null
  }
  return {
    ok: true,
    fxRate,
    markup,
    tierMarkups: { standard: tierValue(map.boost_markup_standard), turbo: tierValue(map.boost_markup_turbo) },
  }
}

// The authoritative quote for one code + quantity. Returns
// { ok: true, ... } or { ok: false, code, message, ... }.
export async function quoteBoost(admin, { serviceCode, quantity }) {
  const entry = findService(serviceCode)
  if (!entry) return { ok: false, code: 'invalid_service', message: 'Unknown service' }

  const qty = Number(quantity)
  if (!Number.isInteger(qty)) {
    return { ok: false, code: 'invalid_quantity', message: 'Quantity must be a whole number' }
  }

  const { data: svc, error } = await admin
    .from('boost_services')
    .select('rate_usd, min_qty, max_qty, active, label, platform, tier, quality, sync_error')
    .eq('code', serviceCode)
    .maybeSingle()

  if (error || !svc) {
    return { ok: false, code: 'service_unavailable', message: 'Service data not found — try syncing provider services' }
  }
  if (!svc.active) {
    return { ok: false, code: 'service_unavailable', message: 'This service is temporarily unavailable' }
  }
  if (svc.sync_error) {
    // Stale or unhealthy pricing data - refuse rather than quote a possibly
    // wrong price. The sync job's own log is where this gets diagnosed.
    return { ok: false, code: 'service_unavailable', message: 'Pricing for this service could not be verified — try again shortly' }
  }
  if (!(svc.rate_usd > 0) || !(svc.max_qty > 0)) {
    return { ok: false, code: 'service_unavailable', message: 'This service has no valid pricing data yet' }
  }

  const min = svc.min_qty || 1
  const max = svc.max_qty
  if (qty < min || qty > max) {
    return {
      ok: false,
      code: 'quantity_out_of_range',
      message: `Quantity must be between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')}`,
      min,
      max,
    }
  }

  const settings = await loadPricingSettings(admin)
  if (!settings.ok) return { ok: false, code: 'pricing_unavailable', message: settings.message }

  // Optional admin-set price for this one service. If the lookup fails for any
  // reason we fall back to the automatic price rather than blocking the sale.
  let overridePer1k = null
  const { data: ov, error: ovError } = await admin
    .from('boost_price_overrides')
    .select('price_per_1k_ngn')
    .eq('code', serviceCode)
    .maybeSingle()
  if (!ovError && ov && validPositive(Number(ov.price_per_1k_ngn))) overridePer1k = Number(ov.price_per_1k_ngn)

  const markup = settings.tierMarkups?.[svc.tier] ?? settings.markup
  const priceNgn = computePrice({
    rateUsd: Number(svc.rate_usd),
    quantity: qty,
    fxRate: settings.fxRate,
    markup,
    overridePer1k,
  })

  if (!Number.isFinite(priceNgn) || priceNgn <= 0) {
    return { ok: false, code: 'price_unavailable', message: 'Could not compute a price for this quantity' }
  }

  return {
    ok: true,
    serviceCode,
    tier: svc.tier,
    platform: svc.platform,
    label: svc.quality ? `${svc.label} (${svc.quality.toUpperCase()})` : svc.label,
    quantity: qty,
    price: priceNgn,     // NGN, integer, authoritative
    pricing: overridePer1k ? 'custom' : 'auto',
    min,
    max,
    providerServiceId: entry.providerServiceId,
    provider: entry.provider,
  }
}