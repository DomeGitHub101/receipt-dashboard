import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Plus, Pencil, Trash2, Check, CalendarClock } from 'lucide-react'
import { api } from './api'
import type { Category, RecurringBill } from './types'
import { Busy, Empty, ErrorBox, Modal, Pal } from './components'
import { message, money, today } from './utils'
import { useI18n } from './i18n'

export default function Recurring({
  month,
  categories,
  onLogged,
  notify,
}: {
  month: string
  categories: Category[]
  onLogged: () => void
  notify: (text: string) => void
}) {
  const { t, lang, catName } = useI18n()
  const [bills, setBills] = useState<RecurringBill[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Partial<RecurringBill> | null>(null)
  const [deleting, setDeleting] = useState<RecurringBill | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [modalError, setModalError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      setBills(await api<RecurringBill[]>('/recurring'))
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function saveBill(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setModalError('')
    const form = new FormData(e.currentTarget)
    try {
      await api(editing?.id ? `/recurring/${editing.id}` : '/recurring', {
        method: editing?.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: String(form.get('name') || ''),
          amount: String(form.get('amount') || '0'),
          kind: String(form.get('kind') || 'expense'),
          category_id: String(form.get('category_id') || categories[0]?.id || ''),
          day_of_month: Number(form.get('day_of_month') || 1),
          notes: String(form.get('notes') || ''),
          active: true,
        }),
      })
      setEditing(null)
      await load()
      notify(lang === 'th' ? 'บันทึกรายการจ่ายประจำแล้ว' : 'Recurring bill saved.')
    } catch (err) {
      setModalError(message(err))
    } finally {
      setSaving(false)
    }
  }

  async function logBill(bill: RecurringBill) {
    setBusyId(bill.id)
    setError('')
    try {
      const res = await api<{ bill: RecurringBill }>(`/recurring/${bill.id}/log`, {
        method: 'POST',
        body: JSON.stringify({ month }),
      })
      setBills((prev) => prev.map((b) => (b.id === bill.id ? res.bill : b)))
      onLogged()
      notify(lang === 'th' ? `ลงบัญชี "${bill.name}" เรียบร้อยแล้ว` : `Logged "${bill.name}" for ${month}.`)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusyId(null)
    }
  }

  async function deleteBill() {
    if (!deleting) return
    setSaving(true)
    setModalError('')
    try {
      await api(`/recurring/${deleting.id}`, { method: 'DELETE' })
      setDeleting(null)
      await load()
      notify(lang === 'th' ? 'ลบรายการจ่ายประจำแล้ว' : 'Recurring bill deleted.')
    } catch (err) {
      setModalError(message(err))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Busy text={t('loadingWorkspace')} />

  const currentMonth = today().slice(0, 7)
  const todayDay = Number(today().slice(8, 10))
  const expenseBills = bills.filter((b) => b.active && b.kind === 'expense')
  const totalFixed = expenseBills.reduce((s, b) => s + Number(b.amount), 0)
  const loggedCount = expenseBills.filter((b) => b.last_logged_month === month).length
  const loggedAmt = expenseBills
    .filter((b) => b.last_logged_month === month)
    .reduce((s, b) => s + Number(b.amount), 0)
  const progressPct = totalFixed > 0 ? Math.min(Math.round((loggedAmt / totalFixed) * 100), 100) : 0

  return (
    <div className="goals-page">
      <ErrorBox error={error} />

      <section className="hero-summary">
        <div className="hero-summary-top">
          <div className="hero-summary-figure">
            <h1>{t('monthlyFixed')}</h1>
            <strong className="hero-total">{money(totalFixed)}</strong>
            {expenseBills.length > 0 && (
              <div className="spend-meter">
                <div className="meter-track" role="meter" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${progressPct}%` }} />
                </div>
                <small>
                  {loggedCount}/{expenseBills.length} {t('billsPaidProgress')} · {money(loggedAmt)}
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
                setEditing({
                  kind: 'expense',
                  day_of_month: 1,
                  category_id:
                    categories.find((c) => c.name === 'Bills & utilities')?.id || categories[0]?.id || '',
                })
              }}
            >
              <Plus size={15} strokeWidth={1.75} />
              {t('newBill')}
            </button>
          </div>
        </div>
      </section>

      {bills.length ? (
        <section className="card">
          <div className="recurring-list">
            {bills.map((bill) => {
              const cat = categories.find((c) => c.id === bill.category_id)
              const isLogged = bill.last_logged_month === month
              const isOverdue = !isLogged && month === currentMonth && bill.day_of_month < todayDay
              const isDueSoon =
                !isLogged &&
                month === currentMonth &&
                bill.day_of_month >= todayDay &&
                bill.day_of_month <= todayDay + 5
              return (
                <div key={bill.id} className="recurring-row">
                  <Pal name={cat?.name || bill.name} color={cat?.color || '#787774'} size={30} />
                  <div className="recurring-main">
                    <div className="recurring-title-line">
                      <strong>{bill.name}</strong>
                      <span className="recurring-due-chip">
                        <CalendarClock size={11} strokeWidth={1.75} />
                        {t('dueDay')} {bill.day_of_month}
                      </span>
                      {isLogged ? (
                        <span className="small-tag ok">
                          <Check size={10} strokeWidth={2.2} /> {t('loggedThisMonth')}
                        </span>
                      ) : isOverdue ? (
                        <span className="small-tag danger-pill">{t('overdue')}</span>
                      ) : isDueSoon ? (
                        <span className="small-tag warn-pill">{t('dueSoon')}</span>
                      ) : null}
                    </div>
                    <span className="recurring-sub">
                      {catName(cat?.name || 'Other')}
                      {bill.notes ? ` · ${bill.notes}` : ''}
                    </span>
                  </div>
                  <div className="recurring-right">
                    <strong className={`recurring-amount ${bill.kind === 'income' ? 'positive' : ''}`}>
                      {bill.kind === 'income' ? '+' : '−'}
                      {money(bill.amount)}
                    </strong>
                    <div className="recurring-actions">
                      {!isLogged && (
                        <button
                          type="button"
                          className="button primary recurring-log-btn"
                          disabled={busyId === bill.id}
                          onClick={() => logBill(bill)}
                        >
                          {t('logNow')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Edit ${bill.name}`}
                        onClick={() => {
                          setModalError('')
                          setEditing(bill)
                        }}
                      >
                        <Pencil size={14} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        className="icon-button danger-text"
                        aria-label={`Delete ${bill.name}`}
                        onClick={() => {
                          setModalError('')
                          setDeleting(bill)
                        }}
                      >
                        <Trash2 size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ) : (
        <section className="card">
          <Empty
            title={t('noBillsTitle')}
            text={t('noBillsText')}
            action={
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  setModalError('')
                  setEditing({
                    kind: 'expense',
                    day_of_month: 1,
                    category_id:
                      categories.find((c) => c.name === 'Bills & utilities')?.id || categories[0]?.id || '',
                  })
                }}
              >
                <Plus size={15} strokeWidth={1.75} />
                {t('newBill')}
              </button>
            }
          />
        </section>
      )}

      {editing && (
        <Modal
          title={editing.id ? t('editBill') : t('newBill')}
          onClose={() => !saving && setEditing(null)}
        >
          <form className="entry-form" onSubmit={saveBill}>
            <ErrorBox error={modalError} />
            <label>
              {t('billName')}
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={editing.name || ''}
                placeholder={t('billNamePlaceholder')}
              />
            </label>
            <div className="form-grid">
              <label>
                {t('amountThbLabel')}
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  defaultValue={editing.amount ?? ''}
                  placeholder="0.00"
                />
              </label>
              <label>
                {t('dueDayLabel')}
                <input
                  name="day_of_month"
                  type="number"
                  min="1"
                  max="31"
                  required
                  defaultValue={editing.day_of_month ?? 1}
                />
              </label>
            </div>
            <div className="form-grid">
              <label>
                {t('txType')}
                <select name="kind" defaultValue={editing.kind || 'expense'}>
                  <option value="expense">{t('viewSpending')}</option>
                  <option value="income">{t('viewIncome')}</option>
                </select>
              </label>
              <label>
                {t('categoryLabel')}
                <select
                  name="category_id"
                  required
                  defaultValue={editing.category_id || categories[0]?.id || ''}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {catName(c.name)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              <span>{t('notesLabel')} <span className="optional">· {t('optional')}</span></span>
              <input
                name="notes"
                maxLength={400}
                defaultValue={editing.notes || ''}
                placeholder={t('billNotesPlaceholder')}
              />
            </label>
            <div className="form-actions">
              <button type="button" className="button secondary" disabled={saving} onClick={() => setEditing(null)}>
                {t('cancel')}
              </button>
              <button className="button primary" disabled={saving}>
                {saving ? t('saving') : t('saveBill')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <Modal title={t('deleteBill')} onClose={() => !saving && setDeleting(null)}>
          <p className="modal-description">“{deleting.name}”</p>
          <ErrorBox error={modalError} />
          <div className="form-actions">
            <button type="button" className="button secondary" disabled={saving} onClick={() => setDeleting(null)}>
              {t('cancel')}
            </button>
            <button type="button" className="button danger" disabled={saving} onClick={deleteBill}>
              {saving ? t('deleting') : t('delete')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
