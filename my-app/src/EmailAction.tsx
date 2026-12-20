import { useState } from 'react'
import type { FormEvent } from 'react'
import { publicApi, clearSession } from './api'
import { Brand, ErrorBox } from './components'
import { message } from './utils'
import { useI18n } from './i18n'

export default function EmailAction({
  action,
  token,
  onDone,
}: {
  action: 'reset' | 'verify'
  token: string
  onDone: () => void
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const data = new FormData(event.currentTarget)
    try {
      const result = await publicApi<{ message: string }>(
        `/auth/${action === 'reset' ? 'reset-password' : 'verify-email'}`,
        { token, new_password: data.get('password') },
      )
      setNotice(result.message)
      if (action === 'reset') clearSession()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="account-action-page">
      <section className="card">
        <Brand />
        <h1>{action === 'reset' ? t('chooseNewPassword') : t('verifyYourEmail')}</h1>
        <ErrorBox error={error} />
        {notice ? (
          <>
            <p role="status">{notice}</p>
            <button className="button primary" onClick={onDone}>
              {t('continueToApp')}
            </button>
          </>
        ) : (
          <form className="entry-form" onSubmit={submit}>
            {action === 'reset' && (
              <label>
                {t('newPassword')}
                <input
                  name="password"
                  type="password"
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  required
                />
              </label>
            )}
            <button className="button primary" disabled={busy}>
              {busy
                ? t('pleaseWait')
                : action === 'reset'
                  ? t('resetPasswordTitle')
                  : t('verifyEmailTitle')}
            </button>
            <button className="text-button" type="button" onClick={onDone}>
              {t('backToSignIn')}
            </button>
          </form>
        )}
      </section>
    </main>
  )
}
