/**
 * SaveResultCard — shown on a results page when the taker has no account.
 *
 * The anonymous-to-account bridge (plan step tg13): the result on screen was
 * just logged with no owner, and this card is the only place that says what
 * an account gives (keep the result, invite Witnesses, join groups) at the
 * moment the taker is most invested. The click books its own event name so
 * the offer's pull is countable; the actual adoption of the result happens
 * after sign-in, in AuthContext via claimMyResults.
 *
 * Renders nothing while the session is still resolving or when a user is
 * already signed in (their result was linked at logging time).
 */
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import NextStep from './NextStep'
import { UserIcon } from './MoonIcons'
import { trackEvent } from '../lib/api'
import { useAuth } from '../context/AuthContext'

export default function SaveResultCard({ instrument, secondary = false }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user, loading } = useAuth()

  if (loading || user) return null

  function handleSave() {
    trackEvent('save_result_cta', { instrument })
    navigate('/auth')
  }

  return (
    <NextStep
      icon={UserIcon}
      label={t('saveResult.label')}
      heading={t('saveResult.heading')}
      body={t('saveResult.body')}
      cta={t('saveResult.cta')}
      onClick={handleSave}
      secondary={secondary}
    />
  )
}
