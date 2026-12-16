/**
 * TeamNudge — card on the result pages pointing a finisher at the team
 * product: one join link, everyone answers, a shared map of the team's
 * roles. Links /groups.
 */
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import NextStep from './NextStep'
import { LastQuarterIcon } from './MoonIcons'
import { trackEvent } from '../lib/api'

export default function TeamNudge({ secondary = false }) {
  const { t }    = useTranslation()
  const navigate = useNavigate()

  function handleClick() {
    trackEvent('team_cta', { path: window.location.pathname })
    navigate('/groups')
  }

  return (
    <NextStep
      icon={LastQuarterIcon}
      label={t('nudge.team.label')}
      heading={t('nudge.team.heading')}
      body={t('nudge.team.body')}
      cta={t('nudge.team.cta')}
      onClick={handleClick}
      secondary={secondary}
    />
  )
}
