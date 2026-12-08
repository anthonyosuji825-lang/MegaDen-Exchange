'use client'
// Save as: components/AdminPageBanners.js
// Admin → Popups → "Page banners": add, edit, switch on/off, schedule and delete the banner sliders.
import { useState, useEffect, useCallback, useRef } from 'react'
import { createClient } from '@/lib/supabase'
import { BANNER_PAGES, bannerPageLabel, BANNER_MAX_BYTES } from '@/lib/bannerPages'

const EMPTY = { id: null, name: '', image_url: '', link_url: '', pages: [], sort_order: 0, is_active: true, starts_at: '', ends_at: '' }

// ISO time <-> the value of a <input type="datetime-local"> (shown in the admin's own time)
const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : '')

function statusOf(b) {
  const now = Date.now()
  if (!b.is_active) return { text: 'Off', tone: 'off' }
  if (b.starts_at && new Date(b.starts_at).getTime() > now) return { text: 'Scheduled', tone: 'soon' }
  if (b.ends_at && new Date(b.ends_at).getTime() <= now) return { text: 'Ended', tone: 'off' }
  return { text: 'Live', tone: 'live' }
}
const TONES = {
  live: { bg: 'rgba(16,185,129,0.12)', color: '#10b981' },
  soon: { bg: 'rgba(245,166,35,0.14)', color: '#d98a0b' },
  off:  { bg: 'rgba(148,163,184,0.15)', color: 'var(--muted)' },
}

// Shrink the picture in the browser so it loads fast on phones (about 1200px wide, WebP)
async function compressPicture(file) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1200 / bmp.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  let blob = null
  for (const q of [0.9, 0.82, 0.72, 0.62, 0.5]) {
    blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', q))
    if (blob && blob.size <= 450 * 1024) break
  }
  return blob
}

export default function AdminPageBanners({ isDesktop }) {
  const [banners, setBanners] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState(null)
  const [pickedFile, setPickedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmId, setConfirmId] = useState(null)
  const fileRef = useRef(null)

  const token = useCallback(async () => {
    const { data: { session } } = await createClient().auth.getSession()
    return session?.access_token
  }, [])
  const jsonHeaders = useCallback(async () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }), [token])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/banners', { headers: await jsonHeaders() })
      const data = await res.json()
      if (!res.ok) setError(data.error || 'Could not load banners.')
      else setBanners(data.banners || [])
    } catch { setError('Could not load banners. Check your connection.') }
    setLoading(false)
  }, [jsonHeaders])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!pickedFile) { setPreviewUrl(''); return }
    const url = URL.createObjectURL(pickedFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [pickedFile])

  const flash = (m) => { setNotice(m); setTimeout(() => setNotice(''), 3500) }

  const openNew = () => {
    setError(''); setPickedFile(null)
    setForm({ ...EMPTY, sort_order: banners.length ? Math.max(...banners.map((b) => b.sort_order || 0)) + 1 : 1 })
  }
  const openEdit = (b) => {
    setError(''); setPickedFile(null)
    setForm({ id: b.id, name: b.name, image_url: b.image_url, link_url: b.link_url || '', pages: b.pages || [], sort_order: b.sort_order || 0, is_active: b.is_active !== false, starts_at: toLocalInput(b.starts_at), ends_at: toLocalInput(b.ends_at) })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const closeForm = () => { setForm(null); setPickedFile(null); setError(''); if (fileRef.current) fileRef.current.value = '' }

  const pickFile = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(f.type)) { setError('Please choose a PNG, JPG or WebP picture.'); e.target.value = ''; return }
    setError('')
    setPickedFile(f)
    if (form && !form.name) setForm((p) => ({ ...p, name: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80) }))
  }

  const togglePage = (id) =>
    setForm((p) => ({ ...p, pages: p.pages.includes(id) ? p.pages.filter((x) => x !== id) : [...p.pages, id] }))

  const save = async () => {
    setError('')
    if (!form.name.trim()) { setError('Please give the banner a name (only you will see it).'); return }
    if (!form.id && !pickedFile) { setError('Please choose a banner picture.'); return }
    if (form.pages.length === 0) { setError('Tick at least one page for the banner to appear on.'); return }
    setSaving(true)
    try {
      let image_url = form.image_url
      if (pickedFile) {
        const blob = await compressPicture(pickedFile)
        if (!blob) throw new Error('Could not prepare the picture. Try a different image.')
        if (blob.size > BANNER_MAX_BYTES) throw new Error('The picture is still too large after compressing. Please use a smaller image.')
        const fd = new FormData()
        fd.append('file', new File([blob], 'banner.webp', { type: blob.type }))
        const up = await fetch('/api/admin/banners/upload', { method: 'POST', headers: { Authorization: `Bearer ${await token()}` }, body: fd })
        const upData = await up.json()
        if (!up.ok) throw new Error(upData.error || 'Picture upload failed.')
        image_url = upData.url
      }
      const body = { ...form, image_url, starts_at: fromLocalInput(form.starts_at), ends_at: fromLocalInput(form.ends_at) }
      const res = await fetch('/api/admin/banners', { method: form.id ? 'PATCH' : 'POST', headers: await jsonHeaders(), body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not save.')
      flash(form.id ? 'Banner saved.' : 'Banner added.')
      closeForm()
      await load()
    } catch (e) { setError(e.message || 'Something went wrong.') }
    setSaving(false)
  }

  const toggleActive = async (b) => {
    setError('')
    try {
      const res = await fetch('/api/admin/banners', { method: 'PATCH', headers: await jsonHeaders(), body: JSON.stringify({ id: b.id, is_active: !b.is_active }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not update.')
      setBanners((list) => list.map((x) => (x.id === b.id ? data.banner : x)))
    } catch (e) { setError(e.message) }
  }

  const remove = async (id) => {
    setError('')
    try {
      const res = await fetch(`/api/admin/banners?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: await jsonHeaders() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not delete.')
      setBanners((list) => list.filter((x) => x.id !== id))
      setConfirmId(null)
      if (form?.id === id) closeForm()
      flash('Banner deleted.')
    } catch (e) { setError(e.message) }
  }

  const input = { width: '100%', padding: '0.65rem 0.9rem', background: 'var(--navy)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)', fontSize: '0.85rem', outline: 'none', fontFamily: 'Inter, sans-serif' }
  const label = { fontSize: '0.72rem', color: 'var(--muted)', display: 'block', marginBottom: '0.35rem' }
  const shownImage = previewUrl || form?.image_url

  return (
    <div style={{ marginBottom: '2.2rem' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.8rem', marginBottom: '1.1rem' }}>
        <div>
          <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '0.92rem', color: 'var(--text)', marginBottom: '0.3rem' }}>Page banners (slider)</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--muted)', lineHeight: 1.5 }}>
            A picture under the page title, like the OPay banner. Choose which pages show it. When a page has more than one banner, they slide automatically.
          </div>
        </div>
        {!form && (
          <button className="action-btn" onClick={openNew}
            style={{ padding: '0.6rem 1rem', background: 'var(--purple)', border: 'none', borderRadius: 10, color: '#fff', fontSize: '0.78rem', fontWeight: 700, fontFamily: 'Outfit, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}>
            + New banner
          </button>
        )}
      </div>

      {error && <div role="alert" style={{ background: 'rgba(244,63,94,0.08)', border: '1px solid rgba(244,63,94,0.25)', borderRadius: 12, padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.78rem', color: '#f43f5e' }}>{error}</div>}
      {notice && <div role="status" style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 12, padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.78rem', color: '#10b981' }}>{notice}</div>}

      {form && (
        <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? '1.1fr 0.9fr' : '1fr', gap: '1rem', marginBottom: '1.4rem', alignItems: 'start' }}>
          <div style={{ background: 'var(--card)', border: '1px solid rgba(108,78,242,0.3)', borderRadius: 16, padding: '1.2rem' }}>
            <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)', marginBottom: '1rem' }}>{form.id ? 'Edit banner' : 'New banner'}</div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={label}>Banner picture <span style={{ opacity: 0.7 }}>(best size 1200 × 300, wide like OPay’s)</span></label>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickFile} disabled={saving} style={{ ...input, padding: '0.55rem 0.7rem' }} />
              <div style={{ fontSize: '0.66rem', color: 'var(--muted)', marginTop: '0.35rem' }}>The picture is shrunk automatically so it loads fast on phones. Put the words inside the picture.</div>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={label}>Name <span style={{ opacity: 0.7 }}>(only you see this)</span></label>
              <input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Numbers promo December" style={input} disabled={saving} />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={label}>Link when tapped <span style={{ opacity: 0.7 }}>(optional)</span></label>
              <input value={form.link_url} onChange={(e) => setForm({ ...form, link_url: e.target.value })} placeholder="/dashboard/numbers  or  https://…" style={input} disabled={saving} />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <label style={{ ...label, marginBottom: 0 }}>Show on these pages</label>
                <span style={{ display: 'flex', gap: '0.8rem', fontSize: '0.7rem' }}>
                  <button type="button" onClick={() => setForm({ ...form, pages: BANNER_PAGES.map((p) => p.id) })} style={{ background: 'none', border: 'none', color: 'var(--purple2)', cursor: 'pointer', fontWeight: 600 }}>All</button>
                  <button type="button" onClick={() => setForm({ ...form, pages: [] })} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontWeight: 600 }}>Clear</button>
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                {BANNER_PAGES.map((p) => {
                  const on = form.pages.includes(p.id)
                  return (
                    <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0.65rem', borderRadius: 10, cursor: 'pointer', fontSize: '0.76rem', color: 'var(--text)', background: on ? 'rgba(108,78,242,0.12)' : 'var(--navy)', border: `1px solid ${on ? 'var(--purple)' : 'var(--border)'}` }}>
                      <input type="checkbox" checked={on} onChange={() => togglePage(p.id)} disabled={saving} style={{ width: 16, height: 16, accentColor: '#6c4ef2', flexShrink: 0 }} />
                      {p.label}
                    </label>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginBottom: '1rem' }}>
              <div>
                <label style={label}>Show from <span style={{ opacity: 0.7 }}>(optional)</span></label>
                <input type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} style={input} disabled={saving} />
              </div>
              <div>
                <label style={label}>Hide after <span style={{ opacity: 0.7 }}>(optional)</span></label>
                <input type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} style={input} disabled={saving} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginBottom: '1.1rem', alignItems: 'end' }}>
              <div>
                <label style={label}>Order in slider <span style={{ opacity: 0.7 }}>(1 first)</span></label>
                <input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} style={input} disabled={saving} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.8rem', color: 'var(--text)', cursor: 'pointer', paddingBottom: '0.7rem' }}>
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} disabled={saving} style={{ width: 18, height: 18, accentColor: '#6c4ef2' }} />
                Switched on
              </label>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button className="action-btn" onClick={save} disabled={saving}
                style={{ padding: '0.7rem 1.3rem', background: 'var(--purple)', border: 'none', borderRadius: 10, color: '#fff', fontSize: '0.82rem', fontWeight: 700, fontFamily: 'Outfit, sans-serif', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Saving…' : form.id ? 'Save changes' : 'Add banner'}
              </button>
              <button className="action-btn" onClick={closeForm} disabled={saving}
                style={{ padding: '0.7rem 1.1rem', background: 'var(--card2)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)', fontSize: '0.82rem', fontWeight: 600 }}>
                Cancel
              </button>
            </div>
          </div>

          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, padding: '1rem' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginBottom: '0.6rem' }}>Preview (how it looks on a page)</div>
            <div style={{ aspectRatio: '4 / 1', borderRadius: 14, overflow: 'hidden', background: 'var(--navy)', border: shownImage ? '1px solid var(--border)' : '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: '0.72rem', textAlign: 'center' }}>
              {shownImage ? <img src={shownImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : 'Choose a picture to preview it'}
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--muted)', lineHeight: 1.6, marginTop: '0.8rem' }}>
              The banner is 4 times wider than it is tall. A picture with another shape is trimmed at the top and bottom to fit, so keep the important words in the middle.
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ color: 'var(--muted)', fontSize: '0.8rem', padding: '1rem 0' }}>Loading banners…</div>
      ) : banners.length === 0 ? (
        <div style={{ background: 'var(--card)', border: '1px dashed var(--border)', borderRadius: 16, padding: '1.8rem 1.2rem', textAlign: 'center', color: 'var(--muted)', fontSize: '0.8rem' }}>
          No page banners yet. Tap “+ New banner” to add your first one.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr', gap: '0.8rem' }}>
          {banners.map((b) => {
            const st = statusOf(b)
            const tone = TONES[st.tone]
            const shown = (b.pages || []).slice(0, 4)
            return (
              <div key={b.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, padding: '0.8rem', opacity: st.tone === 'off' ? 0.75 : 1 }}>
                <div style={{ aspectRatio: '4 / 1', borderRadius: 12, overflow: 'hidden', background: 'var(--navy)', marginBottom: '0.7rem' }}>
                  <img src={b.image_url} alt={b.name} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text)', minWidth: 0, wordBreak: 'break-word' }}>{b.name}</div>
                  <span style={{ fontSize: '0.64rem', fontWeight: 700, padding: '0.2rem 0.55rem', borderRadius: 999, flexShrink: 0, background: tone.bg, color: tone.color }}>{st.text}</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', margin: '0.55rem 0' }}>
                  {shown.map((p) => <span key={p} style={{ fontSize: '0.66rem', padding: '0.15rem 0.5rem', borderRadius: 999, background: 'rgba(108,78,242,0.1)', color: 'var(--purple2)', fontWeight: 600 }}>{bannerPageLabel(p)}</span>)}
                  {(b.pages || []).length > shown.length && <span style={{ fontSize: '0.66rem', color: 'var(--muted)', alignSelf: 'center' }}>+{b.pages.length - shown.length} more</span>}
                </div>
                {(b.starts_at || b.ends_at) && (
                  <div style={{ fontSize: '0.66rem', color: 'var(--muted)', marginBottom: '0.55rem' }}>
                    {b.starts_at ? `From ${new Date(b.starts_at).toLocaleString()}` : ''}{b.starts_at && b.ends_at ? ' · ' : ''}{b.ends_at ? `Until ${new Date(b.ends_at).toLocaleString()}` : ''}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <MiniBtn onClick={() => openEdit(b)}>Edit</MiniBtn>
                  <MiniBtn onClick={() => toggleActive(b)}>{b.is_active ? 'Switch off' : 'Switch on'}</MiniBtn>
                  {confirmId === b.id ? (
                    <>
                      <MiniBtn danger onClick={() => remove(b.id)}>Yes, delete</MiniBtn>
                      <MiniBtn onClick={() => setConfirmId(null)}>Keep</MiniBtn>
                    </>
                  ) : (
                    <MiniBtn danger onClick={() => setConfirmId(b.id)}>Delete</MiniBtn>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function MiniBtn({ children, onClick, danger }) {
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