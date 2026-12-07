// Save as: app/api/admin/tutorials/route.js
// Admin-only: list, create, edit and delete tutorial videos.
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { TUTORIAL_BUCKET, MAX_VIDEO_BYTES, TUTORIAL_CATEGORIES, VIDEO_TYPES } from '@/lib/tutorialConfig'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$/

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

const CATEGORY_IDS = TUTORIAL_CATEGORIES.map((c) => c.id)

// Text fields an admin can change (used by both create and edit).
function cleanFields(body) {
  const title = String(body.title ?? '').trim()
  const description = String(body.description ?? '').trim()
  if (!title || title.length > 100) return { error: 'Title is required (max 100 characters).' }
  if (description.length > 400) return { error: 'Description can be at most 400 characters.' }
  const category = CATEGORY_IDS.includes(body.category) ? body.category : 'general'
  const sort_order = Math.max(-9999, Math.min(9999, parseInt(body.sort_order, 10) || 0))
  const is_published = body.is_published !== false
  return { fields: { title, description, category, sort_order, is_published } }
}

export async function GET(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const { data, error } = await supabase
    .from('tutorial_videos')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ videos: data || [] })
}

// Save a video that was just uploaded.
export async function POST(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }

  const { fields, error: bad } = cleanFields(body)
  if (bad) return NextResponse.json({ error: bad }, { status: 400 })

  const path = String(body.path ?? '')
  if (!PATH_RE.test(path)) return NextResponse.json({ error: 'Invalid video file. Please upload it again.' }, { status: 400 })

  // Make sure the file really arrived in storage, and read its true size.
  const { data: found, error: listErr } = await supabase.storage.from(TUTORIAL_BUCKET).list('', { search: path, limit: 5 })
  const file = (found || []).find((f) => f.name === path)
  if (listErr || !file) return NextResponse.json({ error: 'The upload did not finish. Please upload the video again.' }, { status: 400 })
  const size = Number(file.metadata?.size) || 0
  if (size > MAX_VIDEO_BYTES) {
    await supabase.storage.from(TUTORIAL_BUCKET).remove([path]).catch(() => {})
    return NextResponse.json({ error: 'Video is too large.' }, { status: 413 })
  }

  const { data: pub } = supabase.storage.from(TUTORIAL_BUCKET).getPublicUrl(path)
  const { data, error } = await supabase
    .from('tutorial_videos')
    .insert({ ...fields, video_path: path, video_url: pub.publicUrl, size_bytes: size })
    .select()
    .single()
  if (error) {
    await supabase.storage.from(TUTORIAL_BUCKET).remove([path]).catch(() => {})
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ video: data })
}

// Edit title, description, category, order or visibility.
export async function PATCH(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  if (!body.id) return NextResponse.json({ error: 'Missing video id.' }, { status: 400 })

  // Quick toggle: only flip visibility.
  if (Object.keys(body).every((k) => k === 'id' || k === 'is_published')) {
    const { data, error } = await supabase
      .from('tutorial_videos')
      .update({ is_published: !!body.is_published, updated_at: new Date().toISOString() })
      .eq('id', body.id).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ video: data })
  }

  const { fields, error: bad } = cleanFields(body)
  if (bad) return NextResponse.json({ error: bad }, { status: 400 })
  const { data, error } = await supabase
    .from('tutorial_videos')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', body.id).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ video: data })
}

export async function DELETE(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing video id.' }, { status: 400 })

  const { data: row } = await supabase.from('tutorial_videos').select('video_path').eq('id', id).single()
  const { error } = await supabase.from('tutorial_videos').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (row?.video_path) await supabase.storage.from(TUTORIAL_BUCKET).remove([row.video_path]).catch(() => {})
  return NextResponse.json({ ok: true })
}