/**
 * RadarResultsPage — Cèrcol Radar results: domain radar chart + upgrade prompt.
 *
 * Receives scores via:
 *   a) location.state.{ scores, fromTest } — from RadarTestPage navigation
 *   b) ?r=BASE64 query param — encoded domain scores for sharing
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { DOMAIN_KEYS } from '../data/domains'
import { decodeScores, CLIPBOARD_FEEDBACK_MS } from '../utils/share-url'
import { shareResult, shareLink } from '../utils/role-share'
import { sideFromScores, readVs, buildComparePath } from '../utils/compare'
import { radarScoreToPercent, radarScoreLabel } from '../utils/new-moon-scoring'
import { logResult } from '../utils/logger'
import { trackEvent } from '../lib/api'
import AccuracyRating from '../components/AccuracyRating'
import { useAuth } from '../context/AuthContext'
import { colors } from '../design/tokens'
import { Card, Button, SectionLabel } from '../components/ui'
import { NewMoonIcon } from '../components/MoonIcons'
import { DimensionRow, ReportPageHeader, RadarDataCard, MethodologyNote, CompareCard } from '../components/report'
import InstrumentNudge from '../components/InstrumentNudge'
import TeamNudge from '../components/TeamNudge'
import SaveResultCard from '../components/SaveResultCard'


export default function NewMoonResultsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [copied, setCopied] = useState(false)
  const [sentBack, setSentBack] = useState(false)
  // Set once the result row exists; the accuracy question needs its id.
  const [resultId, setResultId] = useState(null)
  const loggedRef = useRef(false)

  const stateData = location.state
  const sharedParam = searchParams.get('r')

  let scores = null
  let fromTest = false

  if (stateData?.scores) {
    scores = stateData.scores
    fromTest = stateData.fromTest === true
  } else if (sharedParam) {
    scores = decodeScores(sharedParam)
  }

  useEffect(() => {
    if (!scores) navigate('/')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!scores) return null

  // Log on real test completion only
  useEffect(() => {
    if (fromTest && !loggedRef.current) {
      loggedRef.current = true
      logResult(scores, i18n.language, 'newMoon', user?.id ?? null).then(setResultId)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function handleShare() {
    // 'newMoon' matters: these scores are on 1-7 and must be measured
    // against the 1-7 prior (see priorFor in role-scoring.js).
    shareResult(scores, t, () => {
      setCopied(true)
      setTimeout(() => setCopied(false), CLIPBOARD_FEEDBACK_MS)
    }, 'newMoon')
  }

  // The reader arrived from someone's shared result: put the two side by
  // side, and offer to send the pair back so the sharer sees it too.
  const me = sideFromScores(scores, 'newMoon')
  const them = me ? readVs() : null

  function handleSendBack() {
    trackEvent('share_click', { instrument: 'newMoon', slug: 'compare' })
    shareLink({
      title: t('compare.pageTitle'),
      text: t('compare.shareText'),
      url: `${window.location.origin}${buildComparePath(me, them)}`,
    }, () => {
      setSentBack(true)
      setTimeout(() => setSentBack(false), CLIPBOARD_FEEDBACK_MS)
    })
  }

  const domainKeys = DOMAIN_KEYS

  return (
    <main className="py-10 sm:py-16">
      <div className="flex flex-col gap-8">

        {/* Header */}
        <ReportPageHeader
          icon={<NewMoonIcon size={18} style={{ color: colors.textMuted }} />}
          eyebrow={t('home.newMoon.name')}
          title={t('newMoonResults.title')}
          subtitle={t('newMoonResults.subtitle')}
        />

        {/* ── Side by side with whoever shared their result ── */}
        {them && (
          <Card accent="blue" className="shadow-sm p-5 sm:p-8 flex flex-col gap-6">
            <SectionLabel color="blue">{t('compare.title')}</SectionLabel>
            <CompareCard a={me} b={them} aLabel={t('compare.you')} bLabel={t('compare.them')} t={t} />
            <p className="text-xs leading-relaxed" style={{ color: colors.textMuted }}>{t('compare.note')}</p>
            <div>
              <Button variant="primary" onClick={handleSendBack} className="w-full shadow-sm">
                {sentBack ? t('newMoonResults.copied') : t('compare.sendBack')}
              </Button>
              <p className="mt-2 text-xs" style={{ color: colors.textMuted }}>{t('compare.sendBackHint')}</p>
            </div>
          </Card>
        )}

        {/* ── Radar + domain rows ── */}
        <section>
          <RadarDataCard
            scores={scores}
            maxScore={7}
            domainKeys={domainKeys}
            labelFn={(key) => t(`fqDomains.${key}.name`)}
          >
            <div>
              <SectionLabel color="gray" className="mb-3">
                {t('newMoonResults.domainSection')}
              </SectionLabel>
              <div className="flex flex-col divide-y divide-gray-100">
                {domainKeys.map((key) => {
                  const score = scores[key]
                  const pct = radarScoreToPercent(score)
                  const tier = radarScoreLabel(score)
                  return (
                    <div key={key} className="py-3 first:pt-0 last:pb-0">
                      <DimensionRow
                        domainKey={key}
                        domainName={t(`fqDomains.${key}.name`)}
                        score={score}
                        pct={pct}
                        labelTier={tier}
                        labelText={t(`results.scoreLabels.${tier}`)}
                        maxScore={7}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          </RadarDataCard>
        </section>

        {/* ── The one action that brings a second person ── */}
        <Card className="shadow-sm p-5 flex flex-col gap-3">
          <SectionLabel color="blue">{t('newMoonResults.compare')}</SectionLabel>
          <p className="text-sm leading-relaxed" style={{ color: colors.textMuted }}>
            {t('newMoonResults.compareHint')}
          </p>
          <Button variant="primary" onClick={handleShare} className="shadow-sm">
            {copied ? t('newMoonResults.copied') : t('newMoonResults.compare')}
          </Button>
        </Card>

        {/* ── Save-to-account bridge: only for a result just taken, which is
             the one that exists in the database with no owner ── */}
        {fromTest && <SaveResultCard instrument="newMoon" />}

        {/* ── Next instrument nudge ── */}
        <InstrumentNudge target="firstQuarter" />

        {/* ── Team doorway ── */}
        <TeamNudge />

        {/* ── Actions row ── */}
        <div className="flex gap-3">
          <Button variant="secondary" onClick={() => navigate('/')}>
            {t('newMoonResults.retake')}
          </Button>
        </div>

        {/* Disclaimer */}
        <AccuracyRating resultId={resultId} />

        <MethodologyNote>{t('newMoonResults.disclaimer')}</MethodologyNote>

      </div>
    </main>
  )
}
