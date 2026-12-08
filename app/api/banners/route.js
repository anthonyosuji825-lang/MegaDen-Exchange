// Save as: app/api/banners/route.js
// Public: the banners to show on one page, e.g. /api/banners?page=numbers
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { BANNER_PAGE_IDS } from '@/lib/bannerPages'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req) {
  const page = new URL(req.url).searchParams.get('page') || ''
  const empty = NextResponse.json({ banners: [] }, { headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=60' } })
  if (!BANNER_PAGE_IDS.includes(page)) return empty

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('page_banners')
    .select('id, name, image_url, link_url, sort_order')
    .eq('is_active', true)
    .contains('pages', [page])
    .or(`starts_at.is.null,starts_at.lte.${now}`)
    .or(`ends_at.is.null,ends_at.gt.${now}`)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false })
    .limit(10)
  if (error) return empty

  return NextResponse.json(
    { banners: (data || []).map(({ id, name, image_url, link_url }) => ({ id, name, image_url, link_url })) },
    { headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=60' } }
  )
}