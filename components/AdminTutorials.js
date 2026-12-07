'use client'
// Save as: components/AdminTutorials.js
// The "Videos" tab of the admin panel: upload, edit, hide, reorder and delete tutorial videos.
import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase'
import { TUTORIAL_CATEGORIES, categoryLabel, MAX_VIDEO_BYTES, VIDEO_TYPES } from '@/lib/tutorialConfig'

const EMPTY = { id: null, title: '', description: '', category: 'general', sort_order: 0, is_published: true }

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`

export default function AdminTutorials({ isDesktop }) {
  const [videos, setVideos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState(null)
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [playingId, setPlayingId] = useState(null)
  const [confirmId, setConfirmId] = useState(null)
  const fileRef = useRef(null)

  const headers = useCallback(async () => {
    const { data: { session } } = await createClient().auth.getSession()
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/admin/tutorials', { headers: await headers() })
      const data = await res.json()
      if (!res.ok) setError(data.error || 'Could not load videos.')
      else setVideos(data.videos || [])
    } catch { setError('Could not load videos — check your connection.') }
    setLoading(false)
  }, [headers])

  useEffect(() => { load() }, [load])

  // Preview of the chosen file, released when it changes.
  useEffect(() => {
    if (!file) { setPreviewUrl(''); return }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  // Upload timer, so a long upload does not look frozen.
  useEffect(() => {
    if (!saving) { setSeconds(0); return }
    const iv = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(iv)
  }, [saving])

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 3500) }

  const openNew = () => {
    setError(''); setFile(null)
    setForm({ ...EMPTY, sort_order: videos.length ? Math.max(...videos.map((v) => v.sort_order || 0)) + 1 : 1 })
  }
  const openEdit = (v) => {
    setError(''); setFile(null)
    setForm({ id: v.id, title: v.title, description: v.description || '', category: v.category || 'general', sort_order: v.sort_order || 0, is_published: v.is_published !== false, video_url: v.video_url })
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const closeForm = () => { setForm(null); setFile(null); setError(''); if (fileRef.current) fileRef.current.value = '' }

  const pickFile = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    const ext = f.name.includes('.') ? f.name.split('.').pop().toLowerCase() : ''
    if (!VIDEO_TYPES[ext]) { setError('Please choose an MP4, WebM or MOV video.'); e.target.value = ''; return }
    if (f.size > MAX_VIDEO_BYTES) { setError(`That video is ${mb(f.size)}. Keep it under ${mb(MAX_VIDEO_BYTES)} (compress it first, 720p is plenty).`); e.target.value = ''; return }
    setError('')
    setFile(f)
    if (!form.title) setForm((p) => ({ ...p, title: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 100) }))
  }

  const save = async () => {
    setError('')
    if (!form.title.trim()) { setError('Please give the video a title.'); return }
    if (!form.id && !file) { setError('Choose a video file to upload.'); return }
    setSaving(true)
    try {
      const h = await headers()
      if (form.id) {
        const res = await fetch('/api/admin/tutorials', { method: 'PATCH', headers: h, body: JSON.stringify(form) })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Could not save.')
        flash('Saved.')
      } else {
        // 1) get a one-time upload link
        const signRes = await fetch('/api/admin/tutorials/sign', { method: 'POST', headers: h, body: JSON.stringify({ filename: file.name, size: file.size }) })
        const sign = await signRes.json()
        if (!signRes.ok) throw new Error(sign.error || 'Could not start the upload.')
        // 2) send the video straight to storage
        const body = file.type === sign.contentType ? file : file.slice(0, file.size, sign.contentType)
        const { error: upErr } = await createClient().storage.from('tutorials').uploadToSignedUrl(sign.path, sign.token, body, { contentType: sign.contentType })
        if (upErr) throw new Error(upErr.message || 'Upload failed. Check your connection and try again.')
        // 3) save the details
        const res = await fetch('/api/admin/tutorials', { method: 'POST', headers: h, body: JSON.stringify({ ...form, path: sign.path }) })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Could not save.')
        flash('Video uploaded.')
      }
      closeForm()
      await load()
    } catch (e) {
      setError(e.message || 'Something went wrong.')
    }
    setSaving(false)
  }

  const togglePublished = async (v) => {
    setError('')
    try {
      const res = await fetch('/api/admin/tutorials', { method: 'PATCH', headers: await headers(), body: JSON.stringify({ id: v.id, is_published: !v.is_published }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not update.')
      setVideos((list) => list.map((x) => (x.id === v.id ? data.video : x)))
    } catch (e) { setError(e.message) }
  }

  const remove = async (id) => {
    setError('')
    try {
      const res = await fetch(`/api/admin/tutorials?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: await headers() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not delete.')
      setVideos((list) => list.filter((x) => x.id !== id))
      setConfirmId(null)
      if (form?.id === id) closeForm()
      flash('Video deleted.')
    } catch (e) { setError(e.message) }
  }

  const input = { width: '100%', padding: '0.65rem 0.9rem', background: 'var(--navy)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)', fontSize: '0.85rem', outline: 'none', fontFamily: 'Inter, sans-serif' }
  const label = { fontSize: '0.72rem', color: 'var(--muted)', display: 'block', marginBottom: '0.35rem' }
  const hasVideo = !!(previewUrl || form?.video_url)

  return (
    <div style={{ animation: 'fadeSlideIn 0.4s ease' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.8rem', marginBottom: '1.1rem' }}>
        <div>
          <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '0.92rem', color: 'var(--text)', marginBottom: '0.3rem' }}>Tutorial videos</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--muted)', lineHeight: 1.5 }}>Videos you add here show on the Help page, sorted by the order number (smallest first).</div>
        </div>
        {!form && (
          <button className="action-btn" onClick={openNew}
            style={{ padding: '0.6rem 1rem', background: 'var(--purple)', border: 'none', borderRadius: 10, color: '#fff', fontSize: '0.78rem', fontWeight: 700, fontFamily: 'Outfit, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}>
            + Add video
          </button>
        )}
      </div>

      {error && <div role="alert" style={{ background: 'rgba(244,63,94,0.08)', border: '1px solid rgba(244,63,94,0.25)', borderRadius: 12, padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.78rem', color: '#f43f5e' }}>{error}</div>}
      {notice && <div role="status" style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 12, padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.78rem', color: '#10b981' }}>{notice}</div>}

      {form && (
        <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? '1.1fr 0.9fr' : '1fr', gap: '1rem', marginBottom: '1.4rem', alignItems: 'start' }}>
          <div style={{ background: 'var(--card)', border: '1px solid rgba(108,78,242,0.3)', borderRadius: 16, padding: '1.2rem' }}>
            <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)', marginBottom: '1rem' }}>{form.id ? 'Edit video' : 'Add a video'}</div>

            {!form.id && (
              <div style={{ marginBottom: '1rem' }}>
                <label style={label}>Video file <span style={{ opacity: 0.7 }}>(MP4, WebM or MOV, up to {mb(MAX_VIDEO_BYTES)})</span></label>
                <input ref={fileRef} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" onChange={pickFile} disabled={saving}
                  style={{ ...input, padding: '0.55rem 0.7rem' }} />
                {file && <div style={{ fontSize: '0.7rem', color: 'var(--muted)', marginTop: '0.35rem' }}>{file.name} · {mb(file.size)}</div>}
              </div>
            )}

            <div style={{ marginBottom: '1rem' }}>
              <label style={label}>Title</label>
              <input value={form.title} maxLength={100} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. How to buy a foreign number" style={input} disabled={saving} />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={label}>Description <span style={{ opacity: 0.7 }}>(optional, {form.description.length}/400)</span></label>
              <textarea value={form.description} maxLength={400} rows={3} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="One or two lines about what the video covers" style={{ ...input, resize: 'vertical' }} disabled={saving} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginBottom: '1rem' }}>
              <div>
                <label style={label}>Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} style={input} disabled={saving}>
                  {TUTORIAL_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label style={label}>Order <span style={{ opacity: 0.7 }}>(1 shows first)</span></label>
                <input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} style={input} disabled={saving} />
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.8rem', color: 'var(--text)', marginBottom: '1.1rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} disabled={saving} style={{ width: 18, height: 18, accentColor: '#6c4ef2' }} />
              Show on the Help page
            </label>

            {saving && !form.id && (
              <div style={{ background: 'rgba(108,78,242,0.08)', border: '1px solid rgba(108,78,242,0.25)', borderRadius: 12, padding: '0.7rem 0.9rem', marginBottom: '1rem', fontSize: '0.76rem', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ width: 14, height: 14, border: '2px solid rgba(108,78,242,0.3)', borderTopColor: '#6c4ef2', borderRadius: '50%', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
                Uploading {file ? mb(file.size) : ''}… {seconds}s. Please keep this page open.
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button className="action-btn" onClick={save} disabled={saving}
                style={{ padding: '0.7rem 1.3rem', background: 'var(--purple)', border: 'none', borderRadius: 10, color: '#fff', fontSize: '0.82rem', fontWeight: 700, fontFamily: 'Outfit, sans-serif', opacity: saving ? 0.7 : 1 }}>
                {saving ? (form.id ? 'Saving…' : 'Uploading…') : form.id ? 'Save changes' : 'Upload video'}
              </button>
              <button className="action-btn" onClick={closeForm} disabled={saving}
                style={{ padding: '0.7rem 1.1rem', background: 'var(--card2)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)', fontSize: '0.82rem', fontWeight: 600 }}>
                Cancel
              </button>
            </div>
          </div>

          {/* PREVIEW + TIPS */}
          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, padding: '1rem' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginBottom: '0.6rem' }}>Preview</div>
            {hasVideo ? (
              <video key={previewUrl || form.video_url} src={previewUrl || form.video_url} controls playsInline preload="metadata"
                style={{ width: '100%', borderRadius: 12, background: '#000', maxHeight: 320 }} />
            ) : (
              <div style={{ aspectRatio: '16 / 9', borderRadius: 12, background: 'var(--navy)', border: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: '0.75rem', textAlign: 'center', padding: '1rem' }}>
                Choose a video to preview it here
              </div>
            )}
            <div style={{ fontSize: '0.7rem', color: 'var(--muted)', lineHeight: 1.6, marginTop: '0.8rem' }}>
              Tips: export at 720p and keep each video short (1 to 3 minutes). Smaller files load faster for users on mobile data and use less of your storage bandwidth.
            </div>
          </div>
        </div>
      )}

      {/* LIST */}
      {loading ? (
        <div style={{ color: 'var(--muted)', fontSize: '0.8rem', padding: '1.5rem 0' }}>Loading videos…</div>
      ) : videos.length === 0 ? (
        <div style={{ background: 'var(--card)', border: '1px dashed var(--border)', borderRadius: 16, padding: '2rem 1.2rem', textAlign: 'center', color: 'var(--muted)', fontSize: '0.8rem' }}>
          No tutorial videos yet. Tap “+ Add video” to upload your first one.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
          {videos.map((v) => (
            <div key={v.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, padding: '0.9rem 1rem', opacity: v.is_published ? 1 : 0.7 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.8rem' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)', wordBreak: 'break-word' }}>{v.title}</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--muted)', marginTop: '0.25rem' }}>
                    {categoryLabel(v.category)} · {mb(v.size_bytes || 0)} · order {v.sort_order}
                  </div>
                </div>
                <span style={{ fontSize: '0.64rem', fontWeight: 700, padding: '0.2rem 0.55rem', borderRadius: 999, flexShrink: 0, background: v.is_published ? 'rgba(16,185,129,0.12)' : 'rgba(148,163,184,0.15)', color: v.is_published ? '#10b981' : 'var(--muted)' }}>
                  {v.is_published ? 'Live' : 'Hidden'}
                </span>
              </div>

              {v.description && <div style={{ fontSize: '0.75rem', color: 'var(--muted)', lineHeight: 1.5, marginTop: '0.5rem' }}>{v.description}</div>}

              {playingId === v.id && (
                <video src={v.video_url} controls autoPlay playsInline preload="metadata" style={{ width: '100%', borderRadius: 12, background: '#000', marginTop: '0.7rem', maxHeight: 320 }} />
              )}

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.8rem' }}>
                <SmallBtn onClick={() => setPlayingId(playingId === v.id ? null : v.id)}>{playingId === v.id ? 'Close' : '▶ Play'}</SmallBtn>
                <SmallBtn onClick={() => openEdit(v)}>Edit</SmallBtn>
                <SmallBtn onClick={() => togglePublished(v)}>{v.is_published ? 'Hide' : 'Show'}</SmallBtn>
                {confirmId === v.id ? (
                  <>
                    <SmallBtn danger onClick={() => remove(v.id)}>Yes, delete</SmallBtn>
                    <SmallBtn onClick={() => setConfirmId(null)}>Keep</SmallBtn>
                  </>
                ) : (
                  <SmallBtn danger onClick={() => setConfirmId(v.id)}>Delete</SmallBtn>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SmallBtn({ children, onClick, danger }) {
  return (
    <button className="action-btn" onClick={onClick}
      style={{ padding: '0.45rem 0.8rem', borderRadius: 9, fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
        background: danger ? 'rgba(244,63,94,0.08)' : 'var(--card2)',
        border: `1px solid ${danger ? 'rgba(244,63,94,0.3)' : 'var(--border)'}`,
        color: danger ? '#f43f5e' : 'var(--text)' }}>
      {children}
    </button>
  )
}