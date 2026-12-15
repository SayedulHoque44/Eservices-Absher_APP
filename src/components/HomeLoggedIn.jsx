import { useEffect, useRef, useState } from 'react'
import './HomeLoggedIn.css'
import brand from '../../brand/brand.config.json'
import documentCard from '../assets/document-card.png'
import surveyIcon from '../assets/survey-glyph.png'
import chatFabIcon from '../assets/chat-fab-icon.png'
import { SearchIcon, GearIcon, BellIcon, QUICK_ICONS } from './Icons.jsx'

const brandFiles = import.meta.glob('../../brand/*.{svg,png,jpg,jpeg,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
})
const logo = brandFiles[`../../brand/${brand.logo}`]
const badge = brandFiles[`../../brand/${brand.badge}`]

const PULL_MAX = 110 // px the indicator can travel
const PULL_TRIGGER = 70 // px needed to trigger a "refresh"
const REFRESH_MS = 1200 // how long the spinner shows

// Pull-to-refresh on a scroll container. Purely visual: it shows the
// spinner for a moment but does not reload anything.
function usePullToRefresh(scrollRef) {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const state = useRef({ startY: null, pull: 0, refreshing: false })

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const s = state.current

    const onStart = (e) => {
      if (s.refreshing || e.touches.length !== 1 || el.scrollTop > 0) {
        s.startY = null
        return
      }
      s.startY = e.touches[0].clientY
    }

    const onMove = (e) => {
      if (s.startY == null) return
      const dy = e.touches[0].clientY - s.startY
      if (dy <= 0 || el.scrollTop > 0) {
        if (s.pull) {
          s.pull = 0
          setPull(0)
        }
        return
      }
      e.preventDefault() // stop the page bouncing while pulling
      // Rubber-band resistance: harder to pull the further you go.
      s.pull = PULL_MAX * (1 - Math.exp(-dy / (PULL_MAX * 1.6)))
      setDragging(true)
      setPull(s.pull)
    }

    const onEnd = () => {
      if (s.startY == null) return
      s.startY = null
      setDragging(false)
      if (s.pull >= PULL_TRIGGER) {
        s.refreshing = true
        setRefreshing(true)
        setPull(PULL_TRIGGER)
        setTimeout(() => {
          s.refreshing = false
          s.pull = 0
          setRefreshing(false)
          setPull(0)
        }, REFRESH_MS)
      } else {
        s.pull = 0
        setPull(0)
      }
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [scrollRef])

  return { pull, refreshing, dragging }
}

function PullIndicator({ pull, refreshing, dragging }) {
  const progress = Math.min(pull / PULL_TRIGGER, 1)
  const visible = pull > 0 || refreshing
  return (
    <div
      className={`ptr${dragging ? ' is-dragging' : ''}${refreshing ? ' is-refreshing' : ''}`}
      style={{
        transform: `translate(-50%, ${pull - 48}px) scale(${visible ? 1 : 0.6})`,
        opacity: visible ? Math.max(progress, 0.3) : 0,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="ptr-svg" style={refreshing ? undefined : { transform: `rotate(${progress * 270}deg)` }}>
        <circle
          cx="12"
          cy="12"
          r="8"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeDasharray={refreshing ? undefined : `${progress * 40} 100`}
          className="ptr-arc"
        />
      </svg>
    </div>
  )
}

// Logged-in dashboard. Everything is tappable but performs no real action.
export default function HomeLoggedIn({
  text,
  user,
  photo,
  card,
  quickAccess,
  onSettings,
  onProfile,
  onSearch,
  onSeeAllDocuments,
  onPreviewCard,
  onOpenService,
  onAssistant,
}) {
  const scrollRef = useRef(null)
  const ptr = usePullToRefresh(scrollRef)

  return (
    <div className="home">
      <PullIndicator {...ptr} />
      <div className="home-scroll" ref={scrollRef}>
        <header className="home-header">
          <div className="home-brand">
            <img src={logo} alt={brand.appName} className="home-logo" />
            {badge && <img src={badge} alt="" className="home-badge" />}
          </div>
          <div className="home-icons">
            <button type="button" aria-label="Search" onClick={onSearch}>
              <SearchIcon size={23} />
            </button>
            <button type="button" aria-label="Settings" onClick={onSettings}>
              <GearIcon size={23} />
            </button>
            <button type="button" aria-label="Notifications">
              <BellIcon size={23} />
            </button>
          </div>
        </header>

        <div className="home-body">
          <button type="button" className="user-card" onClick={onProfile}>
            <img src={photo} alt="" className="user-photo" />
            <div className="user-info">
              <strong>{user.name}</strong>
              <span>
                {text.idLabel} {user.id}
              </span>
            </div>
          </button>

          <button type="button" className="service-search" onClick={onSearch}>
            <SearchIcon size={21} />
            <span>{text.searchPlaceholder}</span>
          </button>

          <div className="survey-card">
            <span className="survey-icon">
              <img src={surveyIcon} alt="" />
            </span>
            <div className="survey-text">
              <strong>{text.surveyTitle}</strong>
              <p>{text.surveyBody}</p>
              <button type="button" className="survey-action">
                {text.surveyAction}
              </button>
            </div>
          </div>

          <section className="home-section">
            <div className="home-section-head">
              <h2>{text.documentsTitle}</h2>
              <button type="button" className="see-all-link" onClick={onSeeAllDocuments}>
                {text.seeAll}
              </button>
            </div>
            <button type="button" className="document-card id-card" onClick={onPreviewCard}>
              <img src={card || documentCard} alt="" />
            </button>
          </section>

          <section className="quick-access">
            <h2>{text.quickAccessTitle}</h2>
            <div className="qa-grid">
              {quickAccess.map(({ title, desc, icon, wide, action }) => {
                const Icon = QUICK_ICONS[icon] ?? QUICK_ICONS.car
                return (
                  <button
                    type="button"
                    key={title}
                    className={`qa-card${wide ? ' qa-wide' : ''}`}
                    onClick={() => action && onOpenService(action)}
                  >
                    <Icon size={38} className="qa-icon" />
                    <div className="qa-text">
                      <strong>{title}</strong>
                      {desc && <p>{desc}</p>}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      </div>

      <button type="button" className="home-fab" aria-label="Assistant" onClick={onAssistant}>
        <img src={chatFabIcon} alt="" className="home-fab-icon" />
      </button>
    </div>
  )
}
