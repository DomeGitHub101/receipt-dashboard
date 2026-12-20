import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Plus, Pencil, Trash2, Check, Minus } from 'lucide-react'
import { api } from './api'
import type { SavingsGoal } from './types'
import { Busy, Empty, ErrorBox, Modal } from './components'
import { message, money } from './utils'
import { useI18n } from './i18n'

const PRESET_COLORS = ['#346538', '#1f6c9f', '#956400', '#9f2f2d', '#787774']

export default function Goals({
  notify,
  onChanged,
}: {
  notify: (text: string) => void
  onChanged?: () => void
}) {
  const { t, lang, locale } = useI18n()
  const [goals, setGoals] = useState<SavingsGoal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Partial<SavingsGoal> | null>(null)
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null)
  const [adjusting, setAdjusting] = useState<{ goal: SavingsGoal; sign: 1 | -1 } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [modalError, setModalError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      setGoals(await api<SavingsGoal[]>('/goals'))
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function saveGoal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setModalError('')
    const form = new FormData(e.currentTarget)
    const targetDateRaw = String(form.get('target_date') || '').trim()
    try {
      await api(editing?.id ? `/goals/${editing.id}` : '/goals', {
        method: editing?.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: String(form.get('name') || ''),
          target_amount: String(form.get('target_amount') || '0'),
          current_amount: String(form.get('current_amount') || '0'),
          target_date: targetDateRaw || null,
          color: String(form.get('color') || '#346538'),
          notes: String(form.get('notes') || ''),
        }),
      })
      setEditing(null)
      await load()
      onChanged?.()
      notify(editing?.id ? t('goalUpdated') : t('goalCreated'))
    } catch (e) {
      setModalError(message(e))
    } finally {
      setSaving(false)
    }
  }

  async function quickAdjust(goal: SavingsGoal, delta: number) {
    setBusyId(goal.id)
    setError('')
    try {
      const updated = await api<SavingsGoal>(`/goals/${goal.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({ delta }),
      })
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? updated : g)))
      onChanged?.()
      notify(
        lang === 'th'
          ? delta > 0
            ? `ฝากเพิ่ม ${money(delta)} เข้า "${goal.name}" แล้ว`
            : `ถอนออก ${money(Math.abs(delta))} จาก "${goal.name}" แล้ว`
          : delta > 0
            ? `Added ${money(delta)} to ${goal.name}.`
            : `Withdrew ${money(Math.abs(delta))} from ${goal.name}.`,
      )
    } catch (e) {
      setError(message(e))
    } finally {
      setBusyId(null)
    }
  }

  async function submitCustomAdjust(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!adjusting) return
    const form = new FormData(e.currentTarget)
    const amount = Number(form.get('amount') || 0)
    if (amount <= 0) {
      setModalError(t('errPositiveAmount'))
      return
    }
    setSaving(true)
    setModalError('')
    try {
      await quickAdjust(adjusting.goal, adjusting.sign * amount)
      setAdjusting(null)
    } catch (err) {
      setModalError(message(err))
    } finally {
      setSaving(false)
    }
  }

  async function deleteGoal() {
    if (!deleting) return
    setSaving(true)
    setModalError('')
    try {
      await api(`/goals/${deleting.id}`, { method: 'DELETE' })
      setDeleting(null)
      await load()
      onChanged?.()
      notify(t('goalDeleted'))
    } catch (e) {
      setModalError(message(e))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Busy text={t('loadingGoals')} />

  const totalSaved = goals.reduce((s, g) => s + Number(g.current_amount), 0)
  const totalTarget = goals.reduce((s, g) => s + Number(g.target_amount), 0)
  const overallPct = totalTarget > 0 ? Math.min(Math.round((totalSaved / totalTarget) * 100), 100) : 0

  return (
    <div className="goals-page">
      <ErrorBox error={error} />

      <section className="hero-summary">
        <div className="hero-summary-top">
          <div className="hero-summary-figure">
            <h1>
              {lang === 'th'
                ? `${t('totalSavedAcross')} (${goals.length} ${t('pots')})`
                : `${t('totalSavedAcross')} ${goals.length} ${goals.length === 1 ? 'pot' : t('pots')}`}
            </h1>
            <strong className="hero-total">{money(totalSaved)}</strong>
            {totalTarget > 0 && (
              <div className="spend-meter">
                <div
                  className="meter-track"
                  role="meter"
                  aria-valuenow={overallPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span style={{ width: `${overallPct}%`, background: 'var(--color-income)' }} />
                </div>
                <small>
                  {lang === 'th'
                    ? `${overallPct}% ของเป้าหมาย ${money(totalTarget)} · ${t('remaining')} ${money(Math.max(totalTarget - totalSaved, 0))}`
                    : `${overallPct}% of ${money(totalTarget)} ${t('targetWord')} · ${money(Math.max(totalTarget - totalSaved, 0))} ${t('remaining')}`}
                </small>
              </div>
            )}
          </div>
          <div className="hero-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => {
                setModalError('')
                setEditing({ color: '#346538', current_amount: 0 })
              }}
            >
              <Plus size={15} strokeWidth={1.75} />
              {t('newGoal')}
            </button>
          </div>
        </div>
      </section>

      {goals.length ? (
        <div className="goals-grid">
          {goals.map((g) => {
            const cur = Number(g.current_amount)
            const tgt = Number(g.target_amount)
            const pct = tgt > 0 ? Math.min(Math.round((cur / tgt) * 100), 100) : 0
            const done = cur >= tgt
            const isBusy = busyId === g.id
            return (
              <article key={g.id} className="card goal-card">
                <div className="goal-card-head">
                  <div className="goal-title-row">
                    <i className="cat-dot" style={{ background: g.color }} aria-hidden="true" />
                    <div>
                      <h2>{g.name}</h2>
                      {g.notes && <p>{g.notes}</p>}
                    </div>
                  </div>
                  <div className="goal-card-actions">
                    {done ? (
                      <span className="small-tag ok">
                        <Check size={11} strokeWidth={2.2} /> {t('reached')}
                      </span>
                    ) : g.target_date ? (
                      <span className="goal-date">
                        {new Date(`${g.target_date}T12:00:00`).toLocaleDateString(locale, {
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`${t('editGoal')} ${g.name}`}
                      onClick={() => {
                        setModalError('')
                        setEditing(g)
                      }}
                    >
                      <Pencil size={14} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className="icon-button danger-text"
                      aria-label={`${t('deleteGoalBtn')} ${g.name}`}
                      onClick={() => {
                        setModalError('')
                        setDeleting(g)
                      }}
                    >
                      <Trash2 size={14} strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                <div className="goal-numbers">
                  <strong>{money(cur)}</strong>
                  <span>
                    {t('ofWord')} {money(tgt)} · {pct}%
                  </span>
                </div>

                <div className="meter-track">
                  <span style={{ width: `${pct}%`, background: done ? 'var(--color-income)' : g.color }} />
                </div>

                <div className="goal-quick-row">
                  <button
                    type="button"
                    className="button secondary goal-chip"
                    disabled={isBusy}
                    onClick={() => quickAdjust(g, 500)}
                  >
                    +฿500
                  </button>
                  <button
                    type="button"
                    className="button secondary goal-chip"
                    disabled={isBusy}
                    onClick={() => quickAdjust(g, 1000)}
                  >
                    +฿1,000
                  </button>
                  <button
                    type="button"
                    className="button secondary goal-chip"
                    disabled={isBusy}
                    onClick={() => {
                      setModalError('')
                      setAdjusting({ goal: g, sign: 1 })
                    }}
                  >
                    <Plus size={12} strokeWidth={2} />
                    {t('deposit')}
                  </button>
                  {cur > 0 && (
                    <button
                      type="button"
                      className="button secondary goal-chip"
                      disabled={isBusy}
                      onClick={() => {
                        setModalError('')
                        setAdjusting({ goal: g, sign: -1 })
                      }}
                    >
                      <Minus size={12} strokeWidth={2} />
                      {t('withdraw')}
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <section className="card">
          <Empty
            title={t('noGoalsTitle')}
            text={t('noGoalsText')}
            action={
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  setModalError('')
                  setEditing({ color: '#346538', current_amount: 0 })
                }}
              >
                <Plus size={15} strokeWidth={1.75} />
                {t('createFirstGoal')}
              </button>
            }
          />
        </section>
      )}

      {editing && (
        <Modal
          title={editing.id ? t('editGoal') : t('newGoal')}
          onClose={() => !saving && setEditing(null)}
        >
          <form className="entry-form" onSubmit={saveGoal}>
            <ErrorBox error={modalError} />
            <label>
              {t('goalName')}
              <input
                name="name"
                required
                maxLength={80}
                defaultValue={editing.name || ''}
                placeholder={t('goalNamePlaceholder')}
              />
            </label>
            <div className="form-grid">
              <label>
                {t('targetAmountThb')}
                <input
                  name="target_amount"
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  defaultValue={editing.target_amount ?? ''}
                  placeholder="50000"
                />
              </label>
              <label>
                {t('currentSavedThb')}
                <input
                  name="current_amount"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={editing.current_amount ?? 0}
                  placeholder="0"
                />
              </label>
            </div>
            <div className="form-grid">
              <label>
                <span>
                  {t('targetDate')} <span className="optional">· {t('optional')}</span>
                </span>
                <input name="target_date" type="date" defaultValue={editing.target_date || ''} />
              </label>
              <label>
                {t('colorMarker')}
                <input
                  className="color-input"
                  name="color"
                  type="color"
                  defaultValue={editing.color || PRESET_COLORS[0]}
                />
              </label>
            </div>
            <label>
              <span>
                {t('notesLabel')} <span className="optional">· {t('optional')}</span>
              </span>
              <input
                name="notes"
                maxLength={400}
                defaultValue={editing.notes || ''}
                placeholder={t('goalNotesPlaceholder')}
              />
            </label>
            <div className="form-actions">
              <button
                type="button"
                className="button secondary"
                disabled={saving}
                onClick={() => setEditing(null)}
              >
                {t('cancel')}
              </button>
              <button className="button primary" disabled={saving}>
                {saving ? t('saving') : t('saveGoal')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {adjusting && (
        <Modal
          title={
            lang === 'th'
              ? adjusting.sign > 0
                ? `ฝากเพิ่มเข้า "${adjusting.goal.name}"`
                : `ถอนออกจาก "${adjusting.goal.name}"`
              : adjusting.sign > 0
                ? `Deposit to ${adjusting.goal.name}`
                : `Withdraw from ${adjusting.goal.name}`
          }
          onClose={() => !saving && setAdjusting(null)}
        >
          <form className="entry-form" onSubmit={submitCustomAdjust}>
            <ErrorBox error={modalError} />
            <label>
              {t('amountThbLabel')}
              <input
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                autoFocus
                placeholder="0.00"
              />
            </label>
            <div className="form-actions">
              <button
                type="button"
                className="button secondary"
                disabled={saving}
                onClick={() => setAdjusting(null)}
              >
                {t('cancel')}
              </button>
              <button className="button primary" disabled={saving}>
                {saving ? t('updating') : adjusting.sign > 0 ? t('addSavings') : t('withdraw')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <Modal title={t('deleteGoalTitle')} onClose={() => !saving && setDeleting(null)}>
          <p className="modal-description">
            {lang === 'th'
              ? `“${deleting.name}” จะถูกลบอย่างถาวร โดยจะไม่กระทบต่อรายการรายรับ-รายจ่ายของคุณ`
              : `“${deleting.name}” will be removed permanently. Your transactions will not be affected.`}
          </p>
          <ErrorBox error={modalError} />
          <div className="form-actions">
            <button
              type="button"
              className="button secondary"
              disabled={saving}
              onClick={() => setDeleting(null)}
            >
              {t('cancel')}
            </button>
            <button type="button" className="button danger" disabled={saving} onClick={deleteGoal}>
              {saving ? t('deleting') : t('deleteGoalBtn')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
