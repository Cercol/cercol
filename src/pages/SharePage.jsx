/**
 * SharePage — public, prerendered share landing at /share/<roleId>.
 *
 * Purpose: a shared result link previews the user's animal. The 12 routes
 * /share/R01../share/R12 are prerendered, each with its per-role og:image
 * (public/og/role-<roleId>.png) and share title baked in, so social/AI
 * crawlers (which do not run JS) see the right card.
 *
 * The role in the path is the one the sharer's own report computed, so it is
 * authoritative. The scores ride in ?r=<encodedScores> only to render the
 * radar; they are not re-scored here (they carry the instrument's own 1-5 or
 * 1-7 scale, which this route cannot tell apart).
 *
 * No account, no API: a low-friction bridge to the free test.
 *
 * Since 2026-12-15 a link carrying ?i= (the sharer's instrument) turns the
 * invitation into a comparison: see utils/compare.js.
 */
import { useParams, useSearchParams, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { navHref } from '../lib/navigation'
import usePageMeta from '../hooks/usePageMeta'
import { decodeScores } from '../utils/share-url'
import { computeRole } from '../utils/role-scoring'
import { isRoleId, roleOgImage } from '../utils/role-share'
import { parseSide, saveVs, INSTRUMENT_CODES } from '../utils/compare'
import { trackEvent } from '../lib/api'
import RoleCard from '../components/report/RoleCard'

export default function SharePage() {
  const { roleId: raw } = useParams()
  const { t, i18n } = useTranslation()
  const lang = (i18n.language || 'en').slice(0, 2)
  const [params] = useSearchParams()

  const encoded = params.get('r')
  const scores = encoded ? decodeScores(encoded) : null
  // The path role is authoritative: it was computed by the sharer, who knew
  // which instrument (and therefore which response scale) produced the scores.
  // ?r= carries raw scores on the instrument's own scale, so recomputing here
  // would mislabel every 1-7 New Moon link. Recompute only when the path has
  // no usable role, which is the legacy /share/<junk>?r= case.
  const roleId = isRoleId(raw) ? raw : (scores ? computeRole(scores).role : 'R01')
  // A link that also says which instrument the scores came from can be
  // compared with: the visitor takes the ten-item test and lands on both
  // profiles side by side. Older links without ?i= keep the plain invitation.
  const code = params.get('i')
  const comparable = Boolean(parseSide(encoded, code))
  const handleStart = () => {
    if (comparable) saveVs(encoded, code)
    trackEvent('share_cta', {
      slug: roleId,
      instrument: comparable ? INSTRUMENT_CODES[code].instrument : null,
      path: typeof window !== 'undefined' ? window.location.pathname : null,
    })
  }
  const name = t(`roles.${roleId}.name`)
  const essence = t(`roles.${roleId}.essence`)

  usePageMeta({
    title: t('share.title', { role: name }),
    description: t('share.tagline'),
    image: roleOgImage(roleId),
    path: `/share/${roleId}/`,
  })

  return (
    <main className="max-w-3xl mx-auto px-4 py-10 sm:py-16 flex flex-col gap-8">
      {/* The route's one <h1>. Without it the prerendered snapshot, whose test
          link knows nothing of the comparison, stayed on screen for four
          seconds (lib/keepPrerendered.js) and took the visitor's click. */}
      <h1 className="sr-only">{t('share.title', { role: name })}</h1>
      <RoleCard role={roleId} roleName={name} roleEssence={essence} />
      <div className="text-center">
        <p className="text-sm text-gray-500 mb-4">{t(comparable ? 'share.compareTagline' : 'share.tagline')}</p>
        <Link
          to={navHref({ to: '/new-moon' }, lang)}
          onClick={handleStart}
          className="font-semibold inline-flex items-center justify-center transition-colors rounded text-sm px-5 py-2.5 bg-[var(--mm-color-blue)] text-white hover:opacity-90"
        >
          {t(comparable ? 'share.compareCta' : 'share.cta')}
        </Link>
      </div>
    </main>
  )
}
