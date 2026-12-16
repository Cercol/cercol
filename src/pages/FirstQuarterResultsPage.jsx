/**
 * FirstQuarterResultsPage — Cèrcol First Quarter results.
 * 5 domains · 30 facets · IPIP-NEO-60
 *
 * Receives scores via:
 *   a) location.state.{ domains, facets, fromTest } — from FirstQuarterPage navigation
 *   b) ?r=BASE64 query param — encoded domain scores for sharing
 *      (facet scores not available in shared links)
 *
 * All facets are shown unconditionally — First Quarter is a free instrument.
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { FQ_DOMAIN_META } from '../data/first-quarter'
import { DOMAIN_KEYS } from '../data/domains'
import { decodeScores } from '../utils/share-url'
import { fqScoreToPercent, fqScoreLabel } from '../utils/first-quarter-scoring'
import { logResult } from '../utils/logger'
import AccuracyRating from '../components/AccuracyRating'
import { computeRole } from '../utils/role-scoring'
import { FullMoonIcon, FirstQuarterIcon } from '../components/MoonIcons'
import { useAuth } from '../context/AuthContext'
import { colors } from '../design/tokens'
import RoleProbabilityBars from '../components/RoleProbabilityBars'
import { Card, Button, Badge, SectionLabel } from '../components/ui'
import { DimensionRow, FacetAccordion, ReportPageHeader, RoleCard, RadarDataCard, MethodologyNote } from '../components/report'
import InstrumentNudge from '../components/InstrumentNudge'
import CompareNudge from '../components/CompareNudge'
import { NextStepGrid } from '../components/NextStep'
import TeamNudge from '../components/TeamNudge'
import SaveResultCard from '../components/SaveResultCard'
import { answeredIn } from '../data/instrument-variants'


export default function FirstQuarterResultsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  // Set once the result row exists; the accuracy question needs its id.
  const [resultId, setResultId] = useState(null)
  const loggedRef = useRef(false)

  const stateScores = location.state
  const sharedParam = searchParams.get('r')

  let domains  = null
  let facets   = null
  let fromTest = false

  if (stateScores?.domains) {
    domains  = stateScores.domains
    facets   = stateScores.facets ?? null
    fromTest = stateScores.fromTest === true
  } else if (sharedParam) {
    domains = decodeScores(sharedParam)
  }

  if (!domains) {
    navigate('/')
    return null
  }

  // Log on real test completion only
  useEffect(() => {
    if (fromTest && !loggedRef.current) {
      loggedRef.current = true
      logResult(domains, answeredIn(i18n.language, stateScores?.variant), 'firstQuarter', user?.id ?? null, facets).then(setResultId)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const domainKeys = DOMAIN_KEYS
  const roleResult = computeRole(domains, 'firstQuarter')

  return (
    <main className="py-10 sm:py-16">
      <div className="flex flex-col gap-8">

        {/* Header */}
        <ReportPageHeader
          icon={<FirstQuarterIcon size={18} style={{ color: colors.textMuted }} />}
          eyebrow={t('home.firstQuarter.name')}
          title={t('fqResults.title')}
          subtitle={t('fqResults.subtitle')}
        />

        {/* ── Section 1: Role card ── */}
        <section>
          <RoleCard
            role={roleResult.role}
            roleName={t(`roles.${roleResult.role}.name`)}
            roleEssence={t(`roles.${roleResult.role}.essence`)}
            arc={roleResult.arc}
            arcName={(r) => t(`roles.${r}.name`)}
            arcLabel={t('roles.arc_label')}
            badge={<Badge variant="beta" className="self-start">{t('roles.beta_label')}</Badge>}
          />
        </section>

        {/* ── Section 2: Radar (col 1) + Dimension rows (col 2) + Prob bars (col 3) ── */}
        <section>
          <RadarDataCard
            scores={domains}
            domainKeys={domainKeys}
            labelFn={(key) => t(`fqDomains.${key}.name`)}
          >
            <div>
              <SectionLabel color="gray" className="mb-3">
                {t('fqResults.domainSection')}
              </SectionLabel>
              <div className="flex flex-col divide-y divide-gray-100">
                {domainKeys.map((key) => {
                  const score = domains[key]
                  const tier  = fqScoreLabel(score)
                  return (
                    <div key={key} className="py-3 first:pt-0 last:pb-0">
                      <DimensionRow
                        domainKey={key}
                        domainName={t(`fqDomains.${key}.name`)}
                        score={score}
                        pct={fqScoreToPercent(score)}
                        labelTier={tier}
                        labelText={t(`fqResults.scoreLabels.${tier}`)}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
            <RoleProbabilityBars result={roleResult} bare />
          </RadarDataCard>
        </section>

        {/* ── Section 3: 30 facets accordion (only when facets available) ── */}
        {facets && (
          <section>
            <SectionLabel color="gray" className="mb-4">
              {t('fqResults.facetSection')}
            </SectionLabel>
            <FacetAccordion
              domainKeys={domainKeys}
              domainMeta={FQ_DOMAIN_META}
              facets={facets}
              scoreToPercent={fqScoreToPercent}
              scoreLabel={fqScoreLabel}
              domainNs="fqDomains"
              labelNs="fqResults"
              facetCountLabel={t('fqResults.facetsCount')}
              domainDescFn={(key) => {
                const score = domains[key]
                const v = score > 3.5 ? 'high' : score < 2.5 ? 'low' : null
                return v ? t(`dimensions.${key}.${v}`) : null
              }}
              t={t}
            />
          </section>
        )}

        {/* ── What next: one primary step, the rest quiet (components/NextStep) ── */}
        <CompareNudge scores={domains} instrument="firstQuarter" />

        <NextStepGrid>
          {fromTest && !user && <SaveResultCard instrument="firstQuarter" secondary />}
          <InstrumentNudge target="fullMoon" secondary />
          <TeamNudge secondary />
        </NextStepGrid>

        <div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/')} className="-ml-3">
            {t('fqResults.retake')}
          </Button>
        </div>

        {/* Disclaimer */}
        <AccuracyRating resultId={resultId} />

        <MethodologyNote>{t('fqResults.disclaimer')}</MethodologyNote>

      </div>
    </main>
  )
}
