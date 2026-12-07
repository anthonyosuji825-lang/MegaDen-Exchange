// app/api/admin/boost-pricing/route.js
//
//   GET  /api/admin/boost-pricing   -> every sellable boost service with its cost, price and margin
//   POST /api/admin/boost-pricing   -> change prices. Body { action, ... }:
//        { action: 'set_markup',        tier: 'standard'|'turbo', value: number|null, allowLoss? }
//        { action: 'set_price',         code, pricePer1k, allowLoss? }
//        { action: 'clear_price',       code }
//        { action: 'clear_tier_prices', tier }
//
// Admin only. Prices live in the database (app_settings markups and the
// boost_price_overrides table) and are read by lib/boost/pricing.js on every
// quote, so a change here applies to the boost page and to the amount charged
// at checkout straight away, with no redeploy.

import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { log } from '@/lib/logger'
import { CATALOG } from '@/lib/boost/catalog'

export const dynamic = 'force-dynamic'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const TIERS = ['standard', 'turbo']
const MAX_PRICE_PER_1K = 100000000
const MAX_MARKUP = 20
const catalogByCode = Object.fromEntries(CATALOG.map(s => [s.code, s]))

async function requireAdmin() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { get(name) { return cookieStore.get(name)?.value } } }
  )
  const { data: { user }, error } = await supabase.auth.getUser()
  if (!user || error) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const { data: me } = await supabaseAdmin.from('profiles').select('is_admin, email').eq('id', user.id).single()
  if (!me?.is_admin) {
    await log('warning', 'admin', 'Non-admin attempted to change boost pricing', user.id, me?.email || user.email, {})
    return { res: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { user, email: me.email || user.email }
}

async function loadSettings() {
  const { data } = await supabaseAdmin
    .from('app_settings')
    .select('key, value')
    .in('key', ['usd_to_ngn_rate', 'usd_to_ngn_auto_update', 'usd_to_ngn_rate_updated_at', 'boost_markup_multiplier', 'boost_markup_standard', 'boost_markup_turbo'])
  const map = Object.fromEntries((data || []).map(r => [r.key, r.value]))
  const num = (v) => { const n = Number(v); return v !== undefined && v !== null && v !== '' && Number.isFinite(n) && n > 0 ? n : null }
  return {
    fxRate: num(map.usd_to_ngn_rate),
    fxAuto: map.usd_to_ngn_auto_update === 'true',
    fxUpdatedAt: map.usd_to_ngn_rate_updated_at || null,
    globalMarkup: num(map.boost_markup_multiplier),
    tierMarkup: { standard: num(map.boost_markup_standard), turbo: num(map.boost_markup_turbo) },
  }
}

export async function GET() {
  try {
    const auth = await requireAdmin()
    if (auth.res) return auth.res

    const [settings, svcRes, ovRes] = await Promise.all([
      loadSettings(),
      supabaseAdmin.from('boost_services').select('code, platform, tier, provider, label, quality, rate_usd, min_qty, max_qty, active, sync_error, last_synced_at'),
      supabaseAdmin.from('boost_price_overrides').select('code, price_per_1k_ngn, updated_at'),
    ])
    if (svcRes.error) return NextResponse.json({ error: svcRes.error.message }, { status: 500 })

    const overrides = Object.fromEntries((ovRes.data || []).map(o => [o.code, o]))
    const byCode = Object.fromEntries((svcRes.data || []).map(s => [s.code, s]))
    const fx = settings.fxRate || 0

    const services = []
    for (const entry of CATALOG) {
      const s = byCode[entry.code]
      if (!s) continue
      const rate = Number(s.rate_usd) || 0
      const markup = settings.tierMarkup[s.tier] ?? settings.globalMarkup ?? 0
      const costPer1k = rate * fx
      const autoPer1k = costPer1k * markup
      const ov = overrides[s.code]
      const overridePer1k = ov ? Number(ov.price_per_1k_ngn) : null
      const price = overridePer1k ?? autoPer1k
      services.push({
        code: s.code, platform: s.platform, tier: s.tier, provider: s.provider,
        label: s.label, quality: s.quality || null,
        rateUsd: rate, minQty: s.min_qty, maxQty: s.max_qty,
        active: !!s.active, syncError: s.sync_error || null, lastSyncedAt: s.last_synced_at,
        costPer1k, autoPer1k, overridePer1k, price,
        marginPct: price > 0 ? ((price - costPer1k) / price) * 100 : null,
        overrideUpdatedAt: ov?.updated_at || null,
      })
    }

    return NextResponse.json({ settings, services, fetchedAt: new Date().toISOString() })
  } catch (e) {
    console.error('admin/boost-pricing GET error:', e)
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    const auth = await requireAdmin()
    if (auth.res) return auth.res

    const body = await request.json().catch(() => ({}))
    const action = body.action
    const allowLoss = body.allowLoss === true

    // ---- Tier markup -------------------------------------------------------
    if (action === 'set_markup') {
      if (!TIERS.includes(body.tier)) return NextResponse.json({ error: 'Unknown tier' }, { status: 400 })
      const key = `boost_markup_${body.tier}`

      if (body.value === null) {
        const { error } = await supabaseAdmin.from('app_settings').delete().eq('key', key)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        await log('info', 'admin', `Boost markup for ${body.tier} reset to the default`, auth.user.id, auth.email, { tier: body.tier })
        return NextResponse.json({ ok: true })
      }

      const value = Number(body.value)
      if (!Number.isFinite(value) || value <= 0 || value > MAX_MARKUP) {
        return NextResponse.json({ error: `Markup must be a number above 0 and at most ${MAX_MARKUP}.` }, { status: 400 })
      }
      if (value < 1 && !allowLoss) {
        return NextResponse.json({ error: 'below_cost', message: 'A markup under 1.0 sells below what the provider charges you.' }, { status: 409 })
      }
      const rounded = Math.round(value * 1000) / 1000
      const { error } = await supabaseAdmin
        .from('app_settings')
        .upsert({ key, value: String(rounded), updated_at: new Date().toISOString() }, { onConflict: 'key' })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      await log('info', 'admin', `Boost markup for ${body.tier} set to x${rounded}`, auth.user.id, auth.email, { tier: body.tier, markup: rounded })
      return NextResponse.json({ ok: true })
    }

    // ---- Price for one service ---------------------------------------------
    if (action === 'set_price') {
      const entry = catalogByCode[body.code]
      if (!entry) return NextResponse.json({ error: 'Unknown service' }, { status: 400 })
      const price = Number(body.pricePer1k)
      if (!Number.isFinite(price) || price <= 0 || price > MAX_PRICE_PER_1K) {
        return NextResponse.json({ error: 'Price must be a positive number.' }, { status: 400 })
      }
      const rounded = Math.round(price * 100) / 100
      if (!(rounded > 0)) return NextResponse.json({ error: 'Price is too small.' }, { status: 400 })

      if (!allowLoss) {
        const [settings, svc] = await Promise.all([
          loadSettings(),
          supabaseAdmin.from('boost_services').select('rate_usd').eq('code', body.code).maybeSingle(),
        ])
        const cost = (Number(svc.data?.rate_usd) || 0) * (settings.fxRate || 0)
        if (cost > 0 && rounded < cost) {
          return NextResponse.json({ error: 'below_cost', message: 'That price is below what the provider charges you.', costPer1k: cost }, { status: 409 })
        }
      }

      const { error } = await supabaseAdmin
        .from('boost_price_overrides')
        .upsert({ code: body.code, price_per_1k_ngn: rounded, updated_at: new Date().toISOString(), updated_by: auth.user.id }, { onConflict: 'code' })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      await log('info', 'admin', `Boost price set: ${body.code} = ₦${rounded} per 1,000`, auth.user.id, auth.email, { code: body.code, price_per_1k: rounded, below_cost_confirmed: allowLoss })
      return NextResponse.json({ ok: true })
    }

    if (action === 'clear_price') {
      if (!catalogByCode[body.code]) return NextResponse.json({ error: 'Unknown service' }, { status: 400 })
      const { error } = await supabaseAdmin.from('boost_price_overrides').delete().eq('code', body.code)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      await log('info', 'admin', `Boost price reset to automatic: ${body.code}`, auth.user.id, auth.email, { code: body.code })
      return NextResponse.json({ ok: true })
    }

    if (action === 'clear_tier_prices') {
      if (!TIERS.includes(body.tier)) return NextResponse.json({ error: 'Unknown tier' }, { status: 400 })
      const codes = CATALOG.filter(s => s.tier === body.tier).map(s => s.code)
      const { error } = await supabaseAdmin.from('boost_price_overrides').delete().in('code', codes)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      await log('info', 'admin', `All custom ${body.tier} boost prices reset to automatic`, auth.user.id, auth.email, { tier: body.tier })
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    console.error('admin/boost-pricing POST error:', e)
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}