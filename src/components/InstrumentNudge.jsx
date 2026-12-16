/**
 * InstrumentNudge — CTA card shown after completing an instrument,
 * pointing the user to the next logical one in the sequence.
 *
 * Props:
 *   target    — 'firstQuarter' | 'fullMoon'
 *   secondary — quiet tile, for a page whose primary step is another one
 */
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import NextStep from './NextStep'
import { FirstQuarterIcon, FullMoonIcon } from './MoonIcons'
import { trackEvent } from '../lib/api'

const CONFIG = {
  firstQuarter: {
    Icon:  FirstQuarterIcon,
    route: '/first-quarter',
  },
  fullMoon: {
    Icon:  FullMoonIcon,
    route: '/full-moon',
    // The witness funnel's entry point (witness_cta is its exit): a solo
    // finisher clicking through to the instrument that adds Witnesses.
    event: 'witness_invite_cta',
  },
}

export default function InstrumentNudge({ target, secondary = false }) {
  const { t }    = useTranslation()
  const navigate = useNavigate()
  const { Icon, route, event } = CONFIG[target]

  function handleClick() {
    if (event) trackEvent(event, { path: window.location.pathname })
    navigate(route)
  }

  return (
    <NextStep
      icon={Icon}
      label={t('nudge.nextUp')}
      heading={t(`nudge.${target}.heading`)}
      body={t(`nudge.${target}.body`)}
      cta={t(`nudge.${target}.cta`)}
      onClick={handleClick}
      secondary={secondary}
    />
  )
}
