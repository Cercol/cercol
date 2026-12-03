/**
 * HomePage — instrument selection screen.
 * Full-width blue background. Three instrument cards in a horizontal grid.
 * Cards are white with a 3px left border in the instrument color.
 * On hover: card fills with the instrument color, text inverts.
 * This page opts out of Layout's white content wrapper via the home-route
 * exception in Layout.jsx (useLocation check).
 *
 * Phase 10.17: animal wallpaper positions are generated randomly on each
 * page load using a layout algorithm that avoids the card grid zone and
 * prevents icon overlaps.
 */
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { navHref } from '../lib/navigation'
import { colors } from '../design/tokens'
import { NewMoonIcon, FirstQuarterIcon, FullMoonIcon, LastQuarterIcon, RoleIcon } from '../components/MoonIcons'
import { usePageMeta } from '../hooks/usePageMeta'


/** Fixed icon size for the wallpaper — all animals the same scale. */
const ICON_SIZE = 80

/** Animal definitions: all 12 roles repeated to fill the background. */
const ICON_DEFS = [
  'R01','R02','R03','R04','R05','R06','R07','R08','R09','R10','R11','R12',
  'R01','R02','R03','R04','R05','R06','R07','R08','R09','R10','R11','R12',
  'R01','R02','R03','R04','R05','R06','R07','R08','R09','R10','R11','R12',
  'R01','R02','R03','R04',
].map((role, i) => ({ id: `ic${i}`, role }))

/**
 * Card grid exclusion zone in viewport-% coordinates.
 * Conservative: centre 64% × 64% of the viewport where the three
 * instrument cards live. Icons may not overlap this zone.
 */
const CARD_X1 = 18, CARD_X2 = 82
const CARD_Y1 = 18, CARD_Y2 = 82

/**
 * Generates a random layout for the decorative wallpaper icons.
 * Each call produces a different layout — call once per page load.
 *
 * Algorithm:
 *   For each icon, try up to 100 random (x, y) positions in normalised
 *   viewport-% space (with slight edge bleed). Reject positions that
 *   overlap the card zone or that are too close to already-placed icons.
 *   Fall back to a corner slot if no valid position found.
 */
function generateWallpaper() {
  const placed = []

  const r = ICON_SIZE / 20   // icon radius in viewport-% (assumes ~1300px viewport width)

  return ICON_DEFS.map((def) => {
    let cx = -10, cy = -10   // default: hidden off-screen if no slot found

    for (let attempt = 0; attempt < 300; attempt++) {
      // Sample with slight bleed beyond viewport edges for corner/edge effects
      const x = Math.random() * 112 - 6   // –6 % to 106 %
      const y = Math.random() * 112 - 6

      // Reject if the icon circle overlaps the card exclusion zone
      if (x + r > CARD_X1 && x - r < CARD_X2 &&
          y + r > CARD_Y1 && y - r < CARD_Y2) continue

      // Reject if too close to an already-placed icon (1.05× combined radii — slight gap)
      if (placed.some(p => {
        const dx = x - p.x, dy = y - p.y
        return Math.sqrt(dx * dx + dy * dy) < (r + p.r) * 1.02
      })) continue

      cx = x; cy = y
      break
    }

    placed.push({ x: cx, y: cy, r })

    return {
      id:   def.id,
      role: def.role,
      style: {
        left:      `${cx}%`,
        top:       `${cy}%`,
        transform: `translate(-50%, -50%)`,
      },
    }
  })
}

/**
 * InstrumentCard — white card with colored left border.
 * On hover: fills with accentColor; text inverts (white, or black on yellow).
 */
function InstrumentCard({ icon, name, description, meta, accentColor, titleColor, darkHover = false, paymentLabel, to, rel }) {
  const [hovered, setHovered] = useState(false)

  const textColor = hovered ? (darkHover ? colors.black : colors.white) : colors.black
  // titleColor: the h2 title uses accentColor by default, but some accent colors
  // (e.g. yellow #f1c22f) fail WCAG AA contrast on white (1.65:1). Pass a
  // darker variant as titleColor when the default accentColor is inaccessible.
  const defaultTitleColor = titleColor ?? accentColor

  // A real anchor, not a button with onClick: the cards are the home page's
  // only path to the instrument pages, and a click handler is invisible to a
  // crawler. The prerendered home carried no link at all to /first-quarter/,
  // which Google reported as discovered but never crawled.
  return (
    <Link
      to={to}
      rel={rel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="text-left block w-full p-8 cursor-pointer"
      style={{
        backgroundColor: hovered ? accentColor : colors.white,
        color: textColor,
        borderStyle:  'solid',
        borderWidth:  '0 0 0 3px',
        borderColor:  accentColor,
        borderRadius: 4,
        transition:   'background-color 200ms, color 200ms',
      }}
    >
      <div className="mb-6 leading-none flex justify-center" style={{ color: hovered ? textColor : accentColor }}>{icon}</div>

      <h2
        className="text-2xl font-bold mb-2"
        style={{ color: hovered ? textColor : defaultTitleColor, transition: 'color 200ms' }}
      >
        {name}
      </h2>

      <p className="text-sm mb-6" style={{ opacity: hovered ? 0.85 : 0.65 }}>
        {description}
      </p>

      <div className="flex items-center gap-2 flex-wrap">
        <span
          className="text-xs px-2.5 py-1 font-medium"
          style={{ backgroundColor: 'rgba(0,0,0,0.08)', borderRadius: 4 }}
        >
          {meta}
        </span>
        {paymentLabel && (
          <span
            className="text-xs px-2.5 py-1 font-medium"
            style={{ backgroundColor: 'rgba(0,0,0,0.12)', borderRadius: 4 }}
          >
            {paymentLabel}
          </span>
        )}
      </div>
    </Link>
  )
}

export default function HomePage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language?.slice(0, 2) || 'en'
  // Keep the SEO-rich English title/description from the index.html shell
  // for the home (passing undefined leaves them untouched). The localized
  // homes take theirs from seo.home. Until 2026-12-03 they were composed
  // from home.subtitle ("Six languages. Every question has a named source."),
  // so the one page per language that could answer a search for a free
  // personality test carried a title with no such words in it.
  // usePageMeta localizes canonical, hreflang and <html lang> regardless.
  usePageMeta({
    title:       lang === 'en' ? undefined : t('seo.home.title'),
    description: lang === 'en' ? undefined : t('seo.home.description'),
    path: '/',
  })
  const [wallpaper, setWallpaper] = useState([])

  // Generate a fresh random layout on every page load
  useEffect(() => {
    setWallpaper(generateWallpaper())
  }, [])

  return (
    <main
      className="min-h-[calc(100vh-4rem)] flex flex-col relative overflow-hidden"
      style={{ backgroundColor: colors.blue }}
    >
      {/* Visually hidden but in DOM: gives crawlers and screen readers a
          single H1 without disturbing the icon-grid landing design. */}
      <h1 className="sr-only">{t('home.h1')}</h1>

      {/* Decorative animal icons — randomised on each load, behind cards */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        {wallpaper.map(({ id, role, style }) => (
          <div key={id} className="absolute" style={style}>
            <RoleIcon role={role} size={ICON_SIZE} style={{ color: 'white', opacity: 0.38 }} />
          </div>
        ))}
      </div>

      {/* Instrument cards — vertically centered, 3-col desktop, 2 tablet, 1 mobile */}
      <div className="flex-1 flex items-center px-8 lg:px-16 py-12 relative">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6 max-w-screen-xl mx-auto w-full">
          <InstrumentCard
            icon={<NewMoonIcon size={80} />}
            name={t('home.newMoon.name')}
            description={t('home.newMoon.description')}
            meta={t('home.newMoon.meta')}
            accentColor={colors.red}
            to={navHref({ to: '/new-moon' }, lang)}
          />
          <InstrumentCard
            icon={<FirstQuarterIcon size={80} />}
            name={t('home.firstQuarter.name')}
            description={t('home.firstQuarter.description')}
            meta={t('home.firstQuarter.meta')}
            accentColor={colors.green}
            to={navHref({ to: '/first-quarter' }, lang)}
          />
          <InstrumentCard
            icon={<FullMoonIcon size={80} />}
            name={t('home.fullMoon.name')}
            description={t('home.fullMoon.description')}
            meta={t('home.fullMoon.meta')}
            accentColor={colors.yellow}
            titleColor="#8a6100"  // WCAG AA accessibility: yellow #f1c22f on white is 1.65:1; #8a6100 is 5.12:1
            darkHover
            paymentLabel={t('home.fullMoon.paid')}
            to={navHref({ to: '/full-moon' }, lang)}
            rel="nofollow"
          />
          <InstrumentCard
            icon={<LastQuarterIcon size={80} />}
            name={t('home.lastQuarter.name')}
            description={t('home.lastQuarter.description')}
            meta={t('home.lastQuarter.meta')}
            accentColor={colors.black}
            to={navHref({ to: '/groups' }, lang)}
            rel="nofollow"
          />
        </div>
      </div>

    </main>
  )
}
