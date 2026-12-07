// Save as: app/api/admin/tutorials/sign/route.js
// Step 1 of an upload: the admin page asks for a one-time upload link, then sends the
// video straight to Supabase (a video is too big to pass through the server).
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'
import { TUTORIAL_BUCKET, MAX_VIDEO_BYTES, VIDEO_TYPES } from '@/lib/tutorialConfig'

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

export async function POST(req) {
  const supabase = db()
  if (!(await requireAdmin(req, supabase))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })

  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }

  const name = String(body.filename || '')
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : ''
  const size = Number(body.size) || 0

  if (!VIDEO_TYPES[ext]) return NextResponse.json({ error: 'Only MP4, WebM or MOV videos are allowed.' }, { status: 400 })
  if (size <= 0) return NextResponse.json({ error: 'The file looks empty.' }, { status: 400 })
  if (size > MAX_VIDEO_BYTES) {
    return NextResponse.json({ error: `Video is too large. Keep it under ${Math.round(MAX_VIDEO_BYTES / 1024 / 1024)} MB.` }, { status: 413 })
  }

  const path = `${randomUUID()}.${ext}`
  const { data, error } = await supabase.storage.from(TUTORIAL_BUCKET).createSignedUploadUrl(path)
  if (error || !data) return NextResponse.json({ error: error?.message || 'Could not start the upload.' }, { status: 500 })

  return NextResponse.json({ path, signedUrl: data.signedUrl, token: data.token, contentType: VIDEO_TYPES[ext] })
}