/**
 * JoinGroupPage — /groups/join/<token>: a team's one join link.
 *
 * The owner copies the link from the team page and pastes it wherever the
 * team talks. Whoever opens it sees which team it is, signs in if they have
 * not, and confirms. Joining is a click of their own, never automatic: it
 * shows their name and result to the other members.
 */
import { useEffect, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { getJoinInfo, joinGroupByLink, rememberNextPath } from '../lib/api'
import { Card, Button, SectionLabel } from '../components/ui'
import { LastQuarterIcon } from '../components/MoonIcons'

export default function JoinGroupPage() {
  const { token } = useParams()
  const { t } = useTranslation()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(null)
  // 'loading' | 'ready' | 'missing' | 'joining' | 'failed'
  const [state, setState] = useState('loading')

  useEffect(() => {
    getJoinInfo(token)
      .then((g) => { setName(g.name); setState('ready') })
      .catch(() => setState('missing'))
  }, [token])

  async function handleJoin() {
    setState('joining')
    try {
      const g = await joinGroupByLink(token)
      navigate(`/groups/${g.id}`, { replace: true })
    } catch {
      setState('failed')
    }
  }

  if (state === 'loading' || loading) return <main className="min-h-[calc(100vh-4rem)]" />

  return (
    <main className="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)]">
      <div className="w-full max-w-md">
        <Card className="shadow-sm p-8 text-center flex flex-col gap-4">
          {state === 'missing' ? (
            <h1 className="text-sm font-normal text-gray-600 leading-relaxed">{t('join.missing')}</h1>
          ) : (
            <>
              <div>
                <LastQuarterIcon size={36} className="mx-auto mb-3 text-[var(--mm-color-blue)]" />
                <SectionLabel color="blue">{t('lastQuarter.title')}</SectionLabel>
              </div>
              <h1 className="text-2xl font-bold text-gray-900 leading-tight">{t('join.title', { name })}</h1>
              <p className="text-sm text-gray-500 leading-relaxed">
                {t('join.body', { instrument: t('home.fullMoon.name') })}
              </p>
              {user ? (
                <Button variant="primary" className="w-full" disabled={state === 'joining'} onClick={handleJoin}>
                  {t('join.cta')}
                </Button>
              ) : (
                <>
                  <Link
                    to="/auth"
                    onClick={() => rememberNextPath(`/groups/join/${token}`)}
                    className="font-semibold inline-flex items-center justify-center transition-colors rounded text-sm px-5 py-2.5 bg-[var(--mm-color-blue)] text-white hover:opacity-90"
                  >
                    {t('join.signIn')}
                  </Link>
                  <p className="text-xs text-gray-400">{t('join.signInNote')}</p>
                </>
              )}
              {state === 'failed' && (
                <p className="text-xs text-[var(--mm-color-red)]">{t('groupTools.failed')}</p>
              )}
            </>
          )}
        </Card>
      </div>
    </main>
  )
}
