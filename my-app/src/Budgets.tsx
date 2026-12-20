import { useEffect, useState } from 'react'
import { CheckCircle2, PiggyBank, Save, TriangleAlert } from 'lucide-react'
import { api } from './api'
import type { Budget } from './types'
import { Busy, ErrorBox, Pal } from './components'
import { message, money } from './utils'
import { useI18n } from './i18n'

function ratio(spent: number, amount: number) {
  if (!amount) return 0
  return Math.min((spent / amount) * 100, 100)
}

export default function Budgets({
  month,
  revision,
  onSaved,
}: {
  month: string
  revision: number
  onSaved: () => void
}) {
  const { t, lang, catName } = useI18n()
  const [budget, setBudget] = useState<Budget | null>(null)
  const [total, setTotal] = useState('')
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api<Budget>(`/budgets/${month}`)
      .then((data) => {
        if (!active) return
        setBudget(data)
        setTotal(Number(data.amount) ? String(data.amount) : '')
        setAmounts(
          Object.fromEntries(
            data.categories.map((item) => [
              item.category_id,
              Number(item.amount) ? String(item.amount) : '',
            ]),
          ),
        )
      })
      .catch((e) => active && setError(message(e)))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [month, revision])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      const categories = Object.entries(amounts)
        .filter(([, amount]) => Number(amount) > 0)
        .map(([category_id, amount]) => ({ category_id, amount }))
      const data = await api<Budget>(`/budgets/${month}`, {
        method: 'PUT',
        body: JSON.stringify({ amount: total || 0, categories }),
      })
      setBudget(data)
      setSaved(true)
      onSaved()
    } catch (e) {
      setError(message(e))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Busy text={t('loadingBudget')} />
  if (!budget) return <ErrorBox error={error} />
  const planned = Number(budget.amount) > 0
  const over = planned && Number(budget.remaining) < 0
  return (
    <form className="budget-page" onSubmit={submit}>
      <ErrorBox error={error} />
      <section className={`budget-hero ${over ? 'over' : ''} ${planned ? '' : 'unset'}`}>
        <div className="budget-hero-icon">
          <PiggyBank size={30} />
        </div>
        <div className="budget-hero-copy">
          <h2>
            {!planned
              ? t('setBudgetTitle')
              : over
                ? lang === 'th'
                  ? `เกินงบประมาณ ${money(Math.abs(Number(budget.remaining)))}`
                  : `${money(Math.abs(Number(budget.remaining)))} ${t('overBudgetSuffix')}`
                : lang === 'th'
                  ? `งบคงเหลือ ${money(Number(budget.remaining))}`
                  : `${money(Number(budget.remaining))} ${t('remainingSuffix')}`}
          </h2>
          <p>
            {planned
              ? lang === 'th'
                ? `ใช้จ่ายไปแล้ว ${money(Number(budget.spent))} จากงบประมาณรายเดือน ${money(Number(budget.amount))}`
                : `${money(Number(budget.spent))} spent from a ${money(Number(budget.amount))} monthly budget.`
              : lang === 'th'
                ? `ใช้จ่ายไปแล้ว ${money(Number(budget.spent))} กรอกงบรายเดือนเพื่อติดตามยอดคงเหลือ`
                : `${money(Number(budget.spent))} spent so far. Enter an amount to see what’s left.`}
          </p>
          {planned && (
            <div className="budget-track">
              <i style={{ width: `${ratio(Number(budget.spent), Number(budget.amount))}%` }} />
            </div>
          )}
        </div>
        <label className="budget-total">
          <span>{t('monthlyBudget')}</span>
          <div>
            <span>฿</span>
            <input
              aria-label={t('monthlyBudget')}
              type="number"
              min="0"
              step="0.01"
              value={total}
              placeholder="0.00"
              onChange={(e) => setTotal(e.target.value)}
            />
          </div>
        </label>
      </section>

      <section className="card budget-card">
        <div className="section-heading">
          <div>
            <h2>{t('categoryLimits')}</h2>
            <p>{t('categoryLimitsSub')}</p>
          </div>
          <span className="small-tag">{month}</span>
        </div>
        <div className="budget-list">
          {budget.categories.map((item) => {
            const limit = Number(amounts[item.category_id] || 0)
            const itemOver = limit > 0 && Number(item.spent) > limit
            const label = catName(item.name)
            return (
              <div className="budget-row" key={item.category_id}>
                <Pal name={label} color={item.color} size={28} />
                <div className="budget-row-main">
                  <div>
                    <strong>{label}</strong>
                    <span>
                      {lang === 'th'
                        ? `${t('spentWord')} ${money(Number(item.spent))}${limit ? ` ${t('ofWord')} ${money(limit)}` : ''}`
                        : `${money(Number(item.spent))} ${t('spentWord')}${limit ? ` ${t('ofWord')} ${money(limit)}` : ''}`}
                    </span>
                  </div>
                  <div className={`budget-track small ${itemOver ? 'over' : ''}`}>
                    <i
                      style={{
                        width: `${ratio(Number(item.spent), limit)}%`,
                        background: itemOver
                          ? 'var(--color-pastel-red-fg)'
                          : 'var(--color-foreground)',
                      }}
                    />
                  </div>
                </div>
                <label className="category-limit">
                  <span>฿</span>
                  <input
                    aria-label={`${label} ${t('monthlyBudget')}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={amounts[item.category_id] || ''}
                    placeholder={t('noLimit')}
                    onChange={(e) =>
                      setAmounts((current) => ({ ...current, [item.category_id]: e.target.value }))
                    }
                  />
                </label>
                <span className={`budget-state ${itemOver ? 'over' : ''}`}>
                  {itemOver ? (
                    <>
                      <TriangleAlert size={14} /> {t('overWord')}
                    </>
                  ) : limit ? (
                    lang === 'th' ? (
                      `${t('leftWord')} ${money(Math.max(limit - Number(item.spent), 0))}`
                    ) : (
                      `${money(Math.max(limit - Number(item.spent), 0))} ${t('leftWord')}`
                    )
                  ) : (
                    t('notSet')
                  )}
                </span>
              </div>
            )
          })}
        </div>
        <div className="budget-actions">
          {saved && (
            <span className="budget-saved">
              <CheckCircle2 size={16} /> {t('budgetSaved')}
            </span>
          )}
          <button className="button primary" disabled={saving}>
            <Save size={17} />
            {saving ? t('saving') : t('saveBudget')}
          </button>
        </div>
      </section>
    </form>
  )
}
