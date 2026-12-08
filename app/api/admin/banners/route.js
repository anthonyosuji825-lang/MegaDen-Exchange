// Save as: app/api/admin/banners/route.js
// Admin-only: list, create, edit and delete page banners.
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { BANNER_PAGE_IDS, BANNER_BUCKET } from '@/lib/bannerPages'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const db = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

async function requireAdmin(req, supabase) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabase.from('profiles').select('is_admin').eq('id', user.id).single()
  return profile?.is_admin ? user : null
}

const BUCKET_MARK = `/storage/v1/object/public/${BANNER_BUCKET}/`
const fileFromUrl = (url) => (url && url.includes(BUCKET_MARK) ? decodeURIComponent(url.split(BUCKET_MARK)[1].split('?')[0]) : null)

function cleanFields(body) {
  const name = String(body.name ?? '').trim()
  if (!name || name.length > 80) return { error: 'Please give the banner a name (max 80 characters). Only you see it.' }

  const image_url = String(body.image_url ?? '').trim()
  if (!image_url.includes(BUCKET_MARK)) return { error: 'Please upload a banner picture.' }

  const link_url = String(body.link_url ?? '').trim()
  if (link_url && !(/^\/(?!\/)/.test(link_url) || /^https:\/\//i.test(link_url))) {
    return { error: 'The link must start with / (a page in your app, e.g. /dashboard/numbers) or https://' }
  }
  if (link_url.length > 500) return { error: 'The link is too long.' }

  const pages = [...new Set(Array.isArray(body.pages) ? body.pages : [])].filter((p) => BANNER_PAGE_IDS.includes(p))
  if (pages.length === 0) return { error: 'Pick at least one page for the banner to appear on.' }

  const dateOrNull = (v) => {
    if (!v) return null
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
  }
  const starts_at = dateOrNull(body.starts_at)
  const ends_at = dateOrNull(body.ends_at)
  if (starts_at === undefined || ends_at === undefined) return { error: 'One of the dates is not valid.' }
  if (starts_at && ends_at && new Date(ends_at) <= new Date(starts_at)) return { error: 'The end date must be after the start date.' }

  const sort_order = Math.max(-9999, Math.min(9999, parseInt(body.sort_order, 10) || 0))
  return { fields: { name, image_url, link_url, pages, sort_order, is_active: body.is_active !== false, starts_at, ends_at } }
}

export async function GET(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const { data, error } = await supabase
    .from('page_banners')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ banners: data || [] })
}

export async function POST(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  const { fields, error: bad } = cleanFields(body)
  if (bad) return NextResponse.json({ error: bad }, { status: 400 })
  const { data, error } = await supabase.from('page_banners').insert(fields).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ banner: data })
}

export async function PATCH(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  if (!body.id) return NextResponse.json({ error: 'Missing banner id.' }, { status: 400 })

  // Quick on/off switch
  if (Object.keys(body).every((k) => k === 'id' || k === 'is_active')) {
    const { data, error } = await supabase
      .from('page_banners').update({ is_active: !!body.is_active, updated_at: new Date().toISOString() })
      .eq('id', body.id).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ banner: data })
  }

  const { fields, error: bad } = cleanFields(body)
  if (bad) return NextResponse.json({ error: bad }, { status: 400 })
  const { data: before } = await supabase.from('page_banners').select('image_url').eq('id', body.id).single()
  const { data, error } = await supabase
    .from('page_banners').update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', body.id).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // picture was replaced: remove the old file so storage does not fill up
  if (before?.image_url && before.image_url !== fields.image_url) {
    const old = fileFromUrl(before.image_url)
    if (old) await supabase.storage.from(BANNER_BUCKET).remove([old]).catch(() => {})
  }
  return NextResponse.json({ banner: data })
}

export async function DELETE(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing banner id.' }, { status: 400 })
  const { data: row } = await supabase.from('page_banners').select('image_url').eq('id', id).single()
  const { error } = await supabase.from('page_banners').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const file = fileFromUrl(row?.image_url)
  if (file) await supabase.storage.from(BANNER_BUCKET).remove([file]).catch(() => {})
  return NextResponse.json({ ok: true })
}