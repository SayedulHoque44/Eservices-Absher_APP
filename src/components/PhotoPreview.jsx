import { useEffect, useRef } from 'react'
import './PhotoPreview.css'
import { CloseIcon } from './Icons.jsx'

const MAX_SCALE = 4
const DOUBLE_TAP_SCALE = 2.5
const DOUBLE_TAP_MS = 280
const MIN_SHRINK = 0.6

const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
const mid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 })
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const rubber = (v, lo, hi) => (v < lo ? lo + (v - lo) * 0.3 : v > hi ? hi + (v - hi) * 0.3 : v)

// Full-screen profile photo viewer: pinch to zoom, drag to pan while zoomed,
// double-tap to zoom in/out. Pinching below actual size springs back.
export default function PhotoPreview({ open, photo, title = 'Preview Photo', onClose }) {
  const stageRef = useRef(null)
  const imgRef = useRef(null)
  const view = useRef({ scale: 1, x: 0, y: 0 })
  const gesture = useRef(null)
  const lastTap = useRef(0)

  const apply = (animate) => {
    const el = imgRef.current
    if (!el) return
    const { scale, x, y } = view.current
    el.style.transition = animate ? 'transform 0.28s cubic-bezier(0.34, 1.3, 0.64, 1)' : 'none'
    el.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
  }

  const reset = (animate = true) => {
    view.current = { scale: 1, x: 0, y: 0 }
    apply(animate)
  }

  // How far the zoomed photo may move before empty space shows at its edges.
  const panLimits = (s = view.current.scale) => {
    const img = imgRef.current
    const stage = stageRef.current
    if (!img || !stage) return { maxX: 0, maxY: 0 }
    return {
      maxX: Math.max(0, (img.offsetWidth * s - stage.clientWidth) / 2),
      maxY: Math.max(0, (img.offsetHeight * s - stage.clientHeight) / 2),
    }
  }

  const clampPan = () => {
    const { maxX, maxY } = panLimits()
    const v = view.current
    v.x = clamp(v.x, -maxX, maxX)
    v.y = clamp(v.y, -maxY, maxY)
  }

  const stageCenter = () => {
    const r = stageRef.current.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }

  // Zoom to `scale` keeping the photo point under screen point `p` fixed.
  const zoomAt = (p, scale, from = view.current) => {
    const c = stageCenter()
    const cx = (p.x - c.x - from.x) / from.scale
    const cy = (p.y - c.y - from.y) / from.scale
    view.current = { scale, x: p.x - c.x - cx * scale, y: p.y - c.y - cy * scale }
  }

  useEffect(() => {
    reset(false)
  }, [open, photo])

  const onTouchStart = (e) => {
    const t = e.touches
    if (t.length === 1) {
      gesture.current = { type: 'pan', px: t[0].clientX, py: t[0].clientY, ox: view.current.x, oy: view.current.y, multi: false }
    } else if (t.length === 2) {
      gesture.current = { type: 'pinch', dist: dist(t[0], t[1]), start: { ...view.current }, startMid: mid(t[0], t[1]), multi: true }
    }
  }

  const onTouchMove = (e) => {
    const g = gesture.current
    if (!g) return
    const t = e.touches
    if (g.type === 'pinch' && t.length >= 2) {
      const raw = g.start.scale * (dist(t[0], t[1]) / g.dist)
      if (raw >= 1) {
        const scale = Math.min(raw, MAX_SCALE * 1.2)
        const m = mid(t[0], t[1])
        zoomAt(g.startMid, scale, g.start)
        view.current.x += m.x - g.startMid.x
        view.current.y += m.y - g.startMid.y
        const { maxX, maxY } = panLimits()
        view.current.x = rubber(view.current.x, -maxX, maxX)
        view.current.y = rubber(view.current.y, -maxY, maxY)
      } else {
        // Pinched below actual size: shrink the photo a bit, it springs back on release.
        view.current = { scale: Math.max(MIN_SHRINK, 1 - (1 - raw) * 0.7), x: 0, y: 0 }
      }
      apply(false)
    } else if (g.type === 'pan' && t.length === 1 && view.current.scale > 1) {
      const { maxX, maxY } = panLimits()
      view.current.x = rubber(g.ox + t[0].clientX - g.px, -maxX, maxX)
      view.current.y = rubber(g.oy + t[0].clientY - g.py, -maxY, maxY)
      apply(false)
    }
  }

  const onTouchEnd = (e) => {
    const g = gesture.current
    if (!g) return

    if (g.type === 'pinch') {
      if (e.touches.length > 0) {
        const f = e.touches[0]
        gesture.current = { type: 'pan', px: f.clientX, py: f.clientY, ox: view.current.x, oy: view.current.y, multi: true }
      } else {
        gesture.current = null
      }
      const v = view.current
      if (v.scale <= 1) reset(true)
      else {
        if (v.scale > MAX_SCALE) zoomAt(g.startMid, MAX_SCALE)
        clampPan()
        apply(true)
      }
      return
    }

    if (e.touches.length > 0) return
    gesture.current = null

    const end = e.changedTouches[0]
    const tapped = Math.abs(end.clientX - g.px) < 10 && Math.abs(end.clientY - g.py) < 10
    if (tapped && !g.multi && imgRef.current?.contains(e.target)) {
      const now = Date.now()
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0
        if (view.current.scale > 1) reset(true)
        else {
          zoomAt({ x: end.clientX, y: end.clientY }, DOUBLE_TAP_SCALE)
          clampPan()
          apply(true)
        }
        return
      }
      lastTap.current = now
    }

    clampPan()
    apply(true)
  }

  return (
    <div className={`photo-preview${open ? ' is-open' : ''}`} aria-hidden={!open} inert={!open}>
      <header className="photo-preview-bar">
        <button type="button" className="photo-preview-close" aria-label="Close" onClick={onClose}>
          <CloseIcon size={24} />
        </button>
        <span className="photo-preview-title">{title}</span>
      </header>

      <div
        className="photo-preview-stage"
        ref={stageRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        {photo && <img ref={imgRef} src={photo} alt="" className="photo-preview-img" draggable={false} />}
      </div>
    </div>
  )
}
