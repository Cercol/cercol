/**
 * TeamNudge — card on the result pages pointing a finisher at the team
 * product: one join link, everyone answers, a shared map of the team's
 * roles. Links /groups.
 */
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card, Button, SectionLabel } from './ui'
import { LastQuarterIcon } from './MoonIcons'
import { trackEvent } from '../lib/api'

export default function TeamNudge() {
  const { t }    = useTranslation()
  const navigate = useNavigate()

  function handleClick() {
    trackEvent('team_cta', { path: window.location.pathname })
    navigate('/groups')
  }

  return (
    <Card accent="blue" className="p-5">
      <div className="flex items-start gap-3">
        <LastQuarterIcon
          size={22}
          className="text-[var(--mm-color-blue)] shrink-0 mt-0.5"
        />
        <div className="flex-1">
          <SectionLabel color="blue" className="mb-1">
            {t('nudge.team.label')}
          </SectionLabel>
          <h3 className="font-bold text-gray-900 mb-1">
            {t('nudge.team.heading')}
          </h3>
          <p className="text-sm text-gray-500 leading-relaxed mb-4">
            {t('nudge.team.body')}
          </p>
          <Button
            variant="primary"
            onClick={handleClick}
            className="shadow-sm"
          >
            {t('nudge.team.cta')}
          </Button>
        </div>
      </div>
    </Card>
  )
}
