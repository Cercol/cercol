/**
 * ComparePage — /compare?a=…&ai=…&b=…&bi=…: two results side by side.
 *
 * The link is built on a results page by someone who arrived from a shared
 * result and has just taken the test, and sent back to the person who shared.
 * Side a is whoever sends the link, side b whoever it is sent to. Everything
 * is in the URL: no account, no API, nothing stored.
 */
import { useEffect } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { navHref } from '../lib/navigation'
import usePageMeta from '../hooks/usePageMeta'
import { parseSide } from '../utils/compare'
import { Card } from '../components/ui'
import { CompareCard, MethodologyNote } from '../components/report'
import { colors } from '../design/tokens'

export default function ComparePage() {
  const { t, i18n } = useTranslation()
  const lang = (i18n.language || 'en').slice(0, 2)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const a = parseSide(params.get('a'), params.get('ai'))
  const b = parseSide(params.get('b'), params.get('bi'))

  usePageMeta({
    title: t('compare.pageTitle'),
    description: t('share.tagline'),
    path: '/compare/',
    localized: false,
  })

  useEffect(() => {
    if (!a || !b) navigate('/')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!a || !b) return null

  return (
    <main className="max-w-3xl mx-auto px-4 py-10 sm:py-16 flex flex-col gap-8">
      <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: colors.textPrimary }}>
        {t('compare.pageTitle')}
      </h1>
      <Card className="shadow-sm p-5 sm:p-8">
        <CompareCard a={a} b={b} aLabel={t('compare.sender')} bLabel={t('compare.receiver')} t={t} />
      </Card>
      <MethodologyNote>{t('compare.note')}</MethodologyNote>
      <div className="text-center">
        <p className="text-sm text-gray-500 mb-4">{t('share.tagline')}</p>
        <Link
          to={navHref({ to: '/new-moon' }, lang)}
          className="font-semibold inline-flex items-center justify-center transition-colors rounded text-sm px-5 py-2.5 bg-[var(--mm-color-blue)] text-white hover:opacity-90"
        >
          {t('share.cta')}
        </Link>
      </div>
    </main>
  )
}
