/**
 * CompareNudge — the compare step of a results page: send your link, the
 * other person answers ten questions, and the two profiles sit side by side.
 *
 * Props:
 *   scores     — the five domain scores on screen
 *   instrument — 'newMoon' | 'firstQuarter', for the role and the link's ?i=
 *   secondary  — quiet tile, for a page whose primary step is another one
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import NextStep from './NextStep'
import { ShareIcon } from './MoonIcons'
import { shareResult } from '../utils/role-share'
import { CLIPBOARD_FEEDBACK_MS } from '../utils/share-url'

export default function CompareNudge({ scores, instrument, secondary = false }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  function handleShare() {
    shareResult(scores, t, () => {
      setCopied(true)
      setTimeout(() => setCopied(false), CLIPBOARD_FEEDBACK_MS)
    }, instrument)
  }

  return (
    <NextStep
      icon={ShareIcon}
      label={t('newMoonResults.share')}
      heading={t('newMoonResults.compare')}
      body={t('newMoonResults.compareHint')}
      cta={copied ? t('newMoonResults.copied') : t('newMoonResults.compareCta')}
      onClick={handleShare}
      secondary={secondary}
    />
  )
}
