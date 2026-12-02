// app/api/admin/festive-stats/route.js
//
//   GET /api/admin/festive-stats        (admin only)
//
// How much the festive referral bonus has paid out so far, for the admin
// Settings tab.
import { NextResponse } from 'next/server'
import { supabaseAdmin, getAuthedUser } from '@/lib/fleexaShared'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const user = await getAuthedUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { data: profile } = await supabaseAdmin.from('profiles').select('is_admin').eq('id', user.id).single()
    if (!profile?.is_admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { data: setting } = await supabaseAdmin.from('app_settings').select('value').eq('key', 'festive_promo_id').maybeSingle()
    const promoId = String(setting?.value || 'festive').trim() || 'festive'

    const { data: rows, error } = await supabaseAdmin
      .from('festive_referral_bonuses')
      .select('referrer_id, amount, created_at')
      .eq('promo_id', promoId)
      .order('created_at', { ascending: false })
      .limit(1000)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const total = (rows || []).reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
    const recentIds = [...new Set((rows || []).slice(0, 8).map((r) => r.referrer_id))]
    const { data: people } = recentIds.length
      ? await supabaseAdmin.from('profiles').select('id, email, full_name').in('id', recentIds)
      : { data: [] }
    const byId = Object.fromEntries((people || []).map((p) => [p.id, p]))

    return NextResponse.json({
      promo_id: promoId,
      count: (rows || []).length,
      total,
      recent: (rows || []).slice(0, 8).map((r) => ({
        who: byId[r.referrer_id]?.full_name || byId[r.referrer_id]?.email || 'Unknown',
        amount: Number(r.amount) || 0,
        created_at: r.created_at,
      })),
    })
  } catch (err) {
    console.error('[admin/festive-stats]', err)
    return NextResponse.json({ error: 'Failed to load stats' }, { status: 500 })
  }
}