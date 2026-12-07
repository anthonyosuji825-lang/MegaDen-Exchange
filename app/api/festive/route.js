// app/api/festive/route.js
//
//   GET /api/festive
//
// Tells the app whether festive-season mode is live, and (for a logged-in
// customer) how far they are towards the festive referral bonus.
//
// Live = festive_enabled is 'true', festive_started_at is set, and the
// optional festive_end_at has not passed. The end date is checked here on
// every request, so the promo switches itself off on time.
//
// The "real purchase" rule below mirrors festive_order_ok() in festive.sql
// (the database function that actually pays the bonus): completed/active
// orders only, no airtime / data / bills, amount above the minimum, placed
// inside the promo window.
import { NextResponse } from 'next/server'
import { supabaseAdmin, getAuthedUser } from '@/lib/fleexaShared'

export const dynamic = 'force-dynamic'

const num = (v, fallback) => {
  const s = String(v ?? '').trim()
  if (s === '') return fallback
  const n = Number(s)
  return Number.isFinite(n) ? n : fallback
}
const toIso = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return null
  const t = Date.parse(s)
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}
// orders.created_at has no timezone and is stored in UTC.
const asUtcMs = (s) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? s : `${s}Z`)

function isRealPurchase(o, startMs, endMs, minAmount) {
  if (!['completed', 'active'].includes(o.status)) return false
  const type = o.product_type
  if (!type || type.startsWith('bills') || type === 'airtime' || type === 'data') return false
  const amount = Number(o.amount) || 0
  if (amount <= 0 || amount < minAmount) return false
  const created = asUtcMs(o.created_at)
  if (!Number.isFinite(created) || created < startMs) return false
  if (endMs !== null && created > endMs) return false
  return true
}

export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const { data: rows, error } = await supabaseAdmin.from('app_settings').select('key, value').like('key', 'festive_%')
    if (error) return NextResponse.json({ active: false }, { headers })
    const s = {}
    ;(rows || []).forEach((r) => { s[r.key] = r.value })

    const start = toIso(s.festive_started_at)
    const end = toIso(s.festive_end_at)
    const now = Date.now()
    const active = s.festive_enabled === 'true' && !!start && Date.parse(start) <= now && (!end || now <= Date.parse(end))
    if (!active) return NextResponse.json({ active: false }, { headers })

    const promoId = String(s.festive_promo_id || 'festive').trim() || 'festive'
    const bonusAmount = num(s.festive_bonus_amount, 2000)
    const required = Math.max(1, Math.floor(num(s.festive_required_referrals, 2)))
    const minAmount = num(s.festive_min_order_ngn, 0)
    const maxBonuses = Math.max(0, Math.floor(num(s.festive_max_bonuses, 0)))

    // Has the budget cap been used up? Then stop advertising the bonus.
    let capReached = false
    if (maxBonuses > 0) {
      const { count } = await supabaseAdmin.from('festive_referral_bonuses').select('id', { count: 'exact', head: true }).eq('promo_id', promoId)
      capReached = (count || 0) >= maxBonuses
    }

    const body = {
      active: true,
      bonus_open: !capReached && bonusAmount > 0,
      ends_at: end,
      bonus_amount: bonusAmount,
      required_referrals: required,
      min_order_ngn: minAmount,
      // 0 = no freezing on the mobile menu, 100 = heavily frozen (default 40 until you set it)
      freeze_level: Math.max(0, Math.min(100, Math.round(num(s.festive_freeze_level, 40)))),
      me: null,
    }

    const user = await getAuthedUser()
    if (user) {
      const { data: prof } = await supabaseAdmin.from('profiles').select('referral_code').eq('id', user.id).maybeSingle()
      const code = prof?.referral_code
      let referredIds = []
      if (code) {
        const { data: referred } = await supabaseAdmin.from('profiles').select('id').eq('referred_by', code).neq('id', user.id).limit(3000)
        referredIds = (referred || []).map((r) => r.id)
      }

      const startMs = Date.parse(start)
      const endMs = end ? Date.parse(end) : null
      const buyers = new Set()
      for (let i = 0; i < referredIds.length; i += 150) {
        const chunk = referredIds.slice(i, i + 150)
        const { data: orders } = await supabaseAdmin
          .from('orders')
          .select('user_id, product_type, status, amount, created_at')
          .in('user_id', chunk)
          .in('status', ['completed', 'active'])
          .gte('created_at', start)
        ;(orders || []).forEach((o) => { if (isRealPurchase(o, startMs, endMs, minAmount)) buyers.add(o.user_id) })
      }

      const { data: paid } = await supabaseAdmin.from('festive_referral_bonuses').select('amount').eq('promo_id', promoId).eq('referrer_id', user.id)
      const qualified = buyers.size
      body.me = {
        referred_total: referredIds.length,
        qualified,
        progress: qualified % required,
        bonuses_earned: (paid || []).length,
        amount_earned: (paid || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
      }
    }

    return NextResponse.json(body, { headers })
  } catch (err) {
    console.error('[festive]', err)
    return NextResponse.json({ active: false }, { headers })
  }
}