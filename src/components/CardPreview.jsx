import { useEffect, useRef, useState } from 'react'
import './CardPreview.css'
import documentCard from '../assets/document-card.png'
import absherLogo from '../../brand/logo.png'
import { CloseIcon } from './Icons.jsx'

const QR_SIZE = 57 // a version-10 QR code is 57 x 57 modules
const PERIOD = 30 // seconds between QR regenerations
const ALIGN_POS = [6, 28, 50] // version-10 alignment pattern centres
const LOGO_FRAC = 0.24 // share of the QR width kept clear for the logo

// Build a QR-like matrix with the real QR structure (finder, separator,
// timing and alignment patterns) and random data modules elsewhere.
// Not a real (scannable) QR, just for display.
function makeMatrix() {
  const N = QR_SIZE
  const m = Array.from({ length: N }, () => Array(N).fill(false))
  const fixed = Array.from({ length: N }, () => Array(N).fill(false))
  const set = (r, c, on) => {
    if (r < 0 || c < 0 || r >= N || c >= N) return
    m[r][c] = on
    fixed[r][c] = true
  }

  // Finder patterns (7x7) plus their 1-module white separator.
  const finder = (r0, c0) => {
    for (let i = -1; i <= 7; i++) {
      for (let j = -1; j <= 7; j++) {
        const inside = i >= 0 && i <= 6 && j >= 0 && j <= 6
        const edge = i === 0 || i === 6 || j === 0 || j === 6
        const core = i >= 2 && i <= 4 && j >= 2 && j <= 4
        set(r0 + i, c0 + j, inside && (edge || core))
      }
    }
  }
  finder(0, 0)
  finder(0, N - 7)
  finder(N - 7, 0)

  // Timing patterns: alternating modules between the finders.
  for (let k = 8; k < N - 8; k++) {
    set(6, k, k % 2 === 0)
    set(k, 6, k % 2 === 0)
  }

  // Alignment patterns (5x5), skipping those that overlap a finder.
  for (const r of ALIGN_POS) {
    for (const c of ALIGN_POS) {
      const overlapsFinder = (r < 9 && c < 9) || (r < 9 && c > N - 10) || (r > N - 10 && c < 9)
      if (overlapsFinder) continue
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1)
        }
      }
    }
  }

  // Format-information strips next to the finders and the fixed dark module.
  for (let k = 0; k < 9; k++) {
    if (!fixed[8][k]) set(8, k, Math.random() > 0.5)
    if (!fixed[k][8]) set(k, 8, Math.random() > 0.5)
  }
  for (let k = 0; k < 8; k++) {
    set(8, N - 1 - k, Math.random() > 0.5)
    set(N - 1 - k, 8, Math.random() > 0.5)
  }
  set(N - 8, 8, true)

  // Random data everywhere else, with the centre left clear for the logo.
  const half = Math.ceil((N * LOGO_FRAC) / 2)
  const mid = (N - 1) / 2
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (fixed[r][c]) continue
      const inLogo = Math.abs(r - mid) <= half && Math.abs(c - mid) <= half
      m[r][c] = !inLogo && Math.random() > 0.5
    }
  }
  return m
}

// One SVG path for all dark modules (much lighter than thousands of rects).
function matrixPath(m) {
  let d = ''
  m.forEach((row, r) =>
    row.forEach((on, c) => {
      if (on) d += `M${c} ${r}h1v1h-1z`
    }),
  )
  return d
}

function QrCard({ running }) {
  const [matrix, setMatrix] = useState(makeMatrix)
  const [sec, setSec] = useState(PERIOD)

  useEffect(() => {
    if (!running) return
    setSec(PERIOD)
    setMatrix(makeMatrix())
    const id = setInterval(() => {
      setSec((s) => {
        if (s <= 1) {
          setMatrix(makeMatrix())
          return PERIOD
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [running])

  const label = `00:${String(sec).padStart(2, '0')}`
  const N = QR_SIZE

  return (
    <div className="qr-card">
      <div className="qr-leftcol">
        <span className="qr-sidetext">QR code updates every 30 seconds</span>
        <span className="qr-timer">{label}</span>
      </div>
      <div className="qr-box">
        {/* Rotated 90° like the card itself, so the finder patterns sit
            top-left, top-right and bottom-right. */}
        <svg className="qr-svg" viewBox={`0 0 ${N} ${N}`} shapeRendering="crispEdges">
          <rect x="0" y="0" width={N} height={N} fill="#fff" />
          <path d={matrixPath(matrix)} fill="#111" transform={`rotate(90 ${N / 2} ${N / 2})`} />
        </svg>
        <span className="qr-logo">
          <img src={absherLogo} alt="" />
        </span>
      </div>
    </div>
  )
}

const MIN_SCALE = 1
const MAX_SCALE = 4
const DOUBLE_TAP_SCALE = 2.5
const DOUBLE_TAP_MS = 280
const MIN_SHRINK = 0.6 // smallest the whole card may get while pinching in

const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
const mid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 })
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
// Past the limit, movement is damped so it feels like stretching a rubber band.
const rubber = (v, lo, hi) => (v < lo ? lo + (v - lo) * 0.3 : v > hi ? hi + (v - hi) * 0.3 : v)

// Swipeable preview: the digital document card, and swipe up for the QR card.
// The document card supports pinch-to-zoom, panning while zoomed, and
// double-tap to zoom in/out. Zooming happens *inside* the card: the card
// frame (border + rounded corners) stays put and clips the zoomed image.
// Pinching below actual size shrinks the whole card, which springs back.
export default function CardPreview({ open, card, onClose }) {
  const [slide, setSlide] = useState(0)
  const startY = useRef(null)

  const cardRef = useRef(null) // outer frame: only shrinks when pinched in
  const zoomRef = useRef(null) // inner layer: zooms/pans, clipped by the frame
  const view = useRef({ scale: 1, x: 0, y: 0 })
  const shrink = useRef(1)
  const gesture = useRef(null)
  const lastTap = useRef(0)

  const apply = (animate) => {
    const frame = cardRef.current
    const layer = zoomRef.current
    if (!frame || !layer) return
    const { scale, x, y } = view.current
    layer.style.transition = animate ? 'transform 0.25s ease' : 'none'
    layer.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
    frame.style.transition = animate ? 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none'
    frame.style.transform = `scale(${shrink.current})`
  }

  // How far the zoomed image may move before its edge would show inside the card.
  const panLimits = () => {
    const el = cardRef.current
    const s = view.current.scale
    if (!el) return { maxX: 0, maxY: 0 }
    return { maxX: (el.offsetWidth * (s - 1)) / 2, maxY: (el.offsetHeight * (s - 1)) / 2 }
  }

  const clampPan = () => {
    const { maxX, maxY } = panLimits()
    const v = view.current
    v.x = clamp(v.x, -maxX, maxX)
    v.y = clamp(v.y, -maxY, maxY)
  }

  const resetZoom = (animate = true) => {
    view.current = { scale: 1, x: 0, y: 0 }
    shrink.current = 1
    apply(animate)
  }

  // Layout centre of the card (ignoring transforms).
  const cardCenter = () => {
    const r = cardRef.current.parentElement.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }

  // Zoom to `scale` keeping the content point under screen point `p` fixed.
  const zoomAt = (p, scale, from = view.current) => {
    const c = cardCenter()
    const cx = (p.x - c.x - from.x) / from.scale
    const cy = (p.y - c.y - from.y) / from.scale
    view.current = { scale, x: p.x - c.x - cx * scale, y: p.y - c.y - cy * scale }
  }

  useEffect(() => {
    if (!open) setSlide(0)
    resetZoom(false)
  }, [open])

  useEffect(() => {
    if (slide !== 0) resetZoom(false)
  }, [slide])

  const onTouchStart = (e) => {
    const t = e.touches
    if (t.length === 1) {
      startY.current = t[0].clientY
      gesture.current = {
        type: view.current.scale > 1 ? 'pan' : 'swipe',
        px: t[0].clientX,
        py: t[0].clientY,
        ox: view.current.x,
        oy: view.current.y,
        moved: false,
        multi: false,
      }
    } else if (t.length === 2 && slide === 0 && cardRef.current) {
      gesture.current = {
        type: 'pinch',
        dist: dist(t[0], t[1]),
        start: { ...view.current },
        startMid: mid(t[0], t[1]),
        multi: true,
      }
    }
  }

  const onTouchMove = (e) => {
    const g = gesture.current
    if (!g) return
    const t = e.touches
    if (g.type === 'pinch' && t.length >= 2) {
      const raw = g.start.scale * (dist(t[0], t[1]) / g.dist)
      if (raw >= MIN_SCALE) {
        // Zoom the image inside the card.
        shrink.current = 1
        const scale = Math.min(raw, MAX_SCALE * 1.2)
        const m = mid(t[0], t[1])
        zoomAt(g.startMid, scale, g.start)
        view.current.x += m.x - g.startMid.x
        view.current.y += m.y - g.startMid.y
        const { maxX, maxY } = panLimits()
        view.current.x = rubber(view.current.x, -maxX, maxX)
        view.current.y = rubber(view.current.y, -maxY, maxY)
      } else {
        // Pinched below actual size: image at 1x, the whole card shrinks.
        view.current = { scale: 1, x: 0, y: 0 }
        shrink.current = Math.max(MIN_SHRINK, 1 - (1 - raw) * 0.7)
      }
      apply(false)
    } else if (g.type === 'pan' && t.length === 1) {
      const dx = t[0].clientX - g.px
      const dy = t[0].clientY - g.py
      if (Math.abs(dx) + Math.abs(dy) > 4) g.moved = true
      const { maxX, maxY } = panLimits()
      view.current.x = rubber(g.ox + dx, -maxX, maxX)
      view.current.y = rubber(g.oy + dy, -maxY, maxY)
      apply(false)
    }
  }

  const onTouchEnd = (e) => {
    const g = gesture.current
    if (!g) return

    if (g.type === 'pinch') {
      if (e.touches.length > 0) {
        // One finger lifted: continue as a pan with the remaining finger.
        const f = e.touches[0]
        gesture.current = { type: 'pan', px: f.clientX, py: f.clientY, ox: view.current.x, oy: view.current.y, moved: true, multi: true }
      } else {
        gesture.current = null
      }
      const v = view.current
      if (shrink.current < 1 || v.scale <= MIN_SCALE) resetZoom(true) // spring back to actual size
      else {
        if (v.scale > MAX_SCALE) zoomAt(g.startMid, MAX_SCALE)
        clampPan()
        apply(true)
      }
      startY.current = null
      return
    }

    if (e.touches.length > 0) return
    gesture.current = null

    const end = e.changedTouches[0]
    const tapped = Math.abs(end.clientX - g.px) < 10 && Math.abs(end.clientY - g.py) < 10

    // Double-tap on the document card toggles zoom.
    if (tapped && slide === 0 && !g.multi && cardRef.current?.contains(e.target)) {
      const now = Date.now()
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0
        if (view.current.scale > 1) resetZoom(true)
        else {
          zoomAt({ x: end.clientX, y: end.clientY }, DOUBLE_TAP_SCALE)
          clampPan()
          apply(true)
        }
        startY.current = null
        return
      }
      lastTap.current = now
    }

    if (g.type === 'pan') {
      clampPan()
      apply(true)
      startY.current = null
      return
    }

    // Swipe between the document and QR cards (only when not zoomed).
    if (startY.current == null) return
    const dy = end.clientY - startY.current
    if (dy < -45 && slide === 0) setSlide(1)
    else if (dy > 45 && slide === 1) setSlide(0)
    startY.current = null
  }

  return (
    <div className={`preview${open ? ' is-open' : ''}`} aria-hidden={!open} inert={!open}>
      <button type="button" className="preview-close" aria-label="Close" onClick={onClose}>
        <CloseIcon size={26} />
      </button>

      <div
        className="preview-track"
        style={{ transform: `translateY(-${slide * 100}%)` }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div className="preview-slide">
          <div className="doc-card id-card" ref={cardRef}>
            <div className="doc-zoom" ref={zoomRef}>
              <img src={card || documentCard} alt="" className="doc-img" draggable={false} />
            </div>
          </div>
        </div>
        <div className="preview-slide">
          <QrCard running={open && slide === 1} />
        </div>
      </div>
    </div>
  )
}
