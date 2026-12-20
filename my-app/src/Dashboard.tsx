import { useState } from 'react'
import { Plus, ArrowRight, TrendingDown, TrendingUp, CalendarClock, PiggyBank, Check } from 'lucide-react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
} from 'recharts'
import type { Summary, Entry, Category, RecurringBill, SavingsGoal } from './types'
import { Empty } from './components'
import { money, today } from './utils'
import { useI18n } from './i18n'
import { TransactionTable } from './TransactionTable'

// Semantic CSS variables so charts adapt automatically between Light & Dark modes.
const SERIES = {
  expense: {
    color: 'var(--color-foreground)',
    verb: 'spent',
    empty: 'No spending recorded this month.',
  },
  income: {
    color: 'var(--color-income)',
    verb: 'received',
    empty: 'No income recorded this month.',
  },
} as const
type View = 'both' | 'expense' | 'income'
type ChartRange = 'daily' | 'trend'
const VIEW_OPTIONS: { key: View; label: string }[] = [
  { key: 'both', label: 'All' },
  { key: 'expense', label: 'Spending' },
  { key: 'income', label: 'Income' },
]
const MAX_PALS = 6

const compact = (value: number) =>
  value >= 1000 ? `${Number((value / 1000).toFixed(1))}K` : String(value)
const shortMoney = (value: number) => money(Math.round(value))

function axisTicks(max: number) {
  if (max <= 0) return [0]
  const raw = max / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((m) => m >= raw) as number
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

export default function Dashboard({
  summary,
  month,
  entries,
  categories,
  recurringBills = [],
  goals = [],
  onLogBill,
  onManageBills,
  onManageGoals,
  onAdd,
  onAll,
  onEdit,
}: {
  summary: Summary
  month: string
  entries: Entry[]
  categories: Category[]
  recurringBills?: RecurringBill[]
  goals?: SavingsGoal[]
  onLogBill?: (bill: RecurringBill) => Promise<void>
  onManageBills?: () => void
  onManageGoals?: () => void
  onScan?: () => void
  onAdd: () => void
  onAll: () => void
  onEdit: (entry: Entry) => void
}) {
  const { t, lang, locale, catName } = useI18n()
  const [view, setView] = useState<View>('both')
  const [range, setRange] = useState<ChartRange>('daily')
  const [loggingBillId, setLoggingBillId] = useState<string | null>(null)
  const income = Number(summary.income)
  const expense = Number(summary.expense)
  const balance = Number(summary.balance)
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleString(locale, { month: 'short' })
  const fullMonth = new Date(`${month}-01T00:00:00`).toLocaleString(locale, { month: 'long' })
  const prevMonthShort = summary.previous?.month
    ? new Date(`${summary.previous.month}-01T00:00:00`).toLocaleString(locale, { month: 'short' })
    : ''
  const dayLabel = (day: number) => `${day} ${monthName}`
  const pendingBills = recurringBills.filter((b) => b.active && b.last_logged_month !== month)
  const totalGoalSaved = goals.reduce((s, g) => s + Number(g.current_amount), 0)
  const totalGoalTarget = goals.reduce((s, g) => s + Number(g.target_amount), 0)
  const totalGoalPct =
    totalGoalTarget > 0 ? Math.min(Math.round((totalGoalSaved / totalGoalTarget) * 100), 100) : 0
  const featuredGoals = [...goals]
    .sort((a, b) => {
      const aDone = Number(a.current_amount) >= Number(a.target_amount) ? 1 : 0
      const bDone = Number(b.current_amount) >= Number(b.target_amount) ? 1 : 0
      if (aDone !== bDone) return aDone - bDone
      const aPct = Number(a.target_amount) > 0 ? Number(a.current_amount) / Number(a.target_amount) : 0
      const bPct = Number(b.target_amount) > 0 ? Number(b.current_amount) / Number(b.target_amount) : 0
      return bPct - aPct
    })
    .slice(0, 3)

  const daily = summary.daily.map((d) => ({
    day: d.day,
    income: Number(d.income),
    expense: Number(d.expense),
  }))
  const trend = (summary.trend || []).map((row) => ({
    label: new Date(`${row.month}-01T00:00:00`).toLocaleString(locale, { month: 'short' }),
    month: row.month,
    income: Number(row.income),
    expense: Number(row.expense),
    balance: Number(row.balance),
  }))

  const values = daily.map((d) =>
    view === 'both' ? Math.max(d.expense, d.income) : d[view],
  )
  const trendValues = trend.map((t) =>
    view === 'both' ? Math.max(t.expense, t.income) : t[view],
  )
  const total = view === 'income' ? income : view === 'expense' ? expense : expense + income
  const yTicks = axisTicks(Math.max(...(range === 'daily' ? values : trendValues), 0))
  const peak = values.reduce((best, value, i) => (value > values[best] ? i : best), 0)

  const current = today().slice(0, 7)
  const elapsed = month < current ? daily.length : month === current ? Number(today().slice(8)) : 0
  const lastDay = daily.length
  const ticks = [1, 5, 10, 15, 20, 25, lastDay].filter(
    (d, i, all) => d <= lastDay && all.indexOf(d) === i && !(d !== lastDay && lastDay - d < 3),
  )

  const spentShare = income > 0 ? Math.round((expense / income) * 100) : null
  const rows = summary.categories.map((c) => ({ ...c, amount: Number(c.amount) }))
  const shown = rows.length > MAX_PALS + 1 ? rows.slice(0, MAX_PALS) : rows
  const rest = rows.slice(shown.length).reduce((sum, c) => sum + c.amount, 0)
  const pals = rest
    ? [...shown, { name: 'Other', color: '#a3a29e', amount: rest, delta_pct: null }]
    : shown

  const incomeCategories = new Set(
    entries.filter((e) => e.kind === 'income').map((e) => e.category_id),
  )
  const resting = categories.filter(
    (c) => !rows.some((r) => r.name === c.name) && !incomeCategories.has(c.id),
  )

  const insights = summary.insights
  const expenseDelta = insights?.expense_change_pct ?? null
  const incomeDelta = insights?.income_change_pct ?? null

  return (
    <div className="overview-stack">
      {/* Borderless editorial hero directly on the canvas */}
      <section className="hero-summary" aria-labelledby="month-plate-title">
        <div className="hero-summary-top">
          <div className="hero-summary-figure">
            <h1 id="month-plate-title">
              {t('spentIn')} {fullMonth}
            </h1>
            <div className="hero-total-row">
              <strong className="hero-total">{money(expense)}</strong>
              {expenseDelta !== null && prevMonthShort && (
                <span className={`mom-badge ${expenseDelta > 0 ? 'up' : 'down'}`}>
                  {expenseDelta > 0 ? (
                    <TrendingUp size={12} strokeWidth={2} />
                  ) : (
                    <TrendingDown size={12} strokeWidth={2} />
                  )}
                  {expenseDelta > 0 ? `+${expenseDelta}%` : `${expenseDelta}%`} {t('vs')} {prevMonthShort}
                </span>
              )}
            </div>
            {spentShare !== null && (
              <div className="spend-meter">
                <div
                  className="meter-track"
                  role="meter"
                  aria-label="Share of income spent"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(spentShare, 100)}
                >
                  <span
                    className={spentShare > 100 ? 'over' : spentShare > 80 ? 'high' : ''}
                    style={{ width: `${Math.min(spentShare, 100)}%` }}
                  />
                </div>
                <small>
                  {spentShare > 100
                    ? `${spentShare}% ${t('ofMonthlyIncome')} · ${t('overBy')} ${money(expense - income)}`
                    : `${spentShare}% ${t('ofMonthlyIncome')}`}
                </small>
              </div>
            )}
          </div>

          <div className="hero-actions">
            <button type="button" className="button secondary" onClick={onAdd}>
              <Plus size={15} strokeWidth={1.75} />
              {t('addEntry')}
              <kbd>N</kbd>
            </button>
          </div>
        </div>

        <dl className="hero-metrics">
          <div>
            <dt>{t('income')}</dt>
            <dd className="metric-positive">
              {money(income)}
              {incomeDelta !== null && prevMonthShort && (
                <span className="metric-delta">
                  {incomeDelta >= 0 ? `+${incomeDelta}%` : `${incomeDelta}%`} {t('vs')} {prevMonthShort}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>{t('netBalance')}</dt>
            <dd className={balance < 0 ? 'metric-negative' : ''}>
              {money(balance)}
              {insights?.savings_rate !== null && insights?.savings_rate !== undefined && (
                <span className="metric-delta">
                  {insights.savings_rate}% {t('saved')}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>{t('activity')}</dt>
            <dd>
              {summary.count} {t('entries')}
              <span className="metric-sub">
                · {summary.receipts} {t('slips')}
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* Upcoming Recurring Bills Reminder Strip */}
      {pendingBills.length > 0 && onLogBill && (
        <section className="card upcoming-bills-card" aria-label={t('upcomingBills')}>
          <div className="upcoming-bills-head">
            <span className="upcoming-bills-title">
              <CalendarClock size={15} strokeWidth={1.75} />
              {t('upcomingBills')} ({pendingBills.length})
            </span>
            {onManageBills && (
              <button type="button" className="text-button" onClick={onManageBills}>
                {t('manageBills')}
                <ArrowRight size={14} strokeWidth={1.75} />
              </button>
            )}
          </div>
          <div className="upcoming-bills-list">
            {pendingBills.slice(0, 3).map((bill) => (
              <div key={bill.id} className="upcoming-bill-item">
                <div>
                  <strong>{bill.name}</strong>
                  <span>
                    {t('dueDay')} {bill.day_of_month} · {money(bill.amount)}
                  </span>
                </div>
                <button
                  type="button"
                  className="button secondary recurring-log-btn"
                  disabled={loggingBillId === bill.id}
                  onClick={async () => {
                    setLoggingBillId(bill.id)
                    try {
                      await onLogBill(bill)
                    } finally {
                      setLoggingBillId(null)
                    }
                  }}
                >
                  {t('logNow')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Local Smart Insight Summary Strip */}
      {summary.count > 0 && insights && (
        <section className="insights-strip" aria-label="Monthly spending insights">
          <div className="insight-cell">
            <span className="insight-kicker">{t('insightSavings')}</span>
            <p>
              {insights.savings_rate !== null ? (
                insights.savings_rate >= 0 ? (
                  lang === 'th' ? (
                    <>เก็บได้ <strong>{insights.savings_rate}%</strong> ของรายรับ ({money(balance)})</>
                  ) : (
                    <>Saved <strong>{insights.savings_rate}%</strong> of income ({money(balance)})</>
                  )
                ) : lang === 'th' ? (
                  <>ใช้จ่ายเกินรายรับ <strong>{Math.abs(insights.savings_rate)}%</strong> ในเดือนนี้</>
                ) : (
                  <>Overspent income by <strong>{Math.abs(insights.savings_rate)}%</strong> this month</>
                )
              ) : lang === 'th' ? (
                <>ยังไม่มีรายรับบันทึกในเดือน{fullMonth}</>
              ) : (
                <>No income logged in {fullMonth}</>
              )}
            </p>
          </div>

          <div className="insight-cell">
            <span className="insight-kicker">{t('insightRhythm')}</span>
            <p>
              {lang === 'th' ? (
                <>
                  <strong>{insights.no_spend_days}</strong> วันไม่ใช้จ่ายเลย
                  {insights.weekend_share !== null && (
                    <> · เสาร์–อาทิตย์ <strong>{insights.weekend_share}%</strong> ของรายจ่าย</>
                  )}
                </>
              ) : (
                <>
                  <strong>{insights.no_spend_days}</strong> no-spend {insights.no_spend_days === 1 ? 'day' : 'days'}
                  {insights.weekend_share !== null && (
                    <> · <strong>{insights.weekend_share}%</strong> on weekends</>
                  )}
                </>
              )}
            </p>
          </div>

          <div className="insight-cell">
            <span className="insight-kicker">{t('insightMom')}</span>
            <p>
              {insights.biggest_category_increase ? (
                lang === 'th' ? (
                  <>
                    <strong>{catName(insights.biggest_category_increase.name)}</strong> เพิ่มขึ้น{' '}
                    <strong>+{shortMoney(Number(insights.biggest_category_increase.delta))}</strong> เทียบเดือนก่อน
                  </>
                ) : (
                  <>
                    <strong>{catName(insights.biggest_category_increase.name)}</strong> rose{' '}
                    <strong>+{shortMoney(Number(insights.biggest_category_increase.delta))}</strong> vs {prevMonthShort}
                  </>
                )
              ) : insights.top_category ? (
                lang === 'th' ? (
                  <>หมวดสูงสุดคือ <strong>{catName(insights.top_category.name)}</strong> ({insights.top_category.share}%)</>
                ) : (
                  <>Top category: <strong>{catName(insights.top_category.name)}</strong> ({insights.top_category.share}%)</>
                )
              ) : lang === 'th' ? (
                <>เริ่มบันทึกรายจ่ายเพื่อดูแนวโน้มเทียบเดือนก่อน</>
              ) : (
                <>Log expenses to track month-over-month trends</>
              )}
            </p>
          </div>
        </section>
      )}

      {/* Asymmetric flat Bento Grid: Cashflow (Daily / 6-month MoM trend) + Ranked categories */}
      <div className="bento-grid">
        <section className="card bento-chart">
          <div className="section-heading">
            <div>
              <h2>{range === 'daily' ? t('dailyCashflow') : t('sixMonthComparison')}</h2>
              <p>
                {range === 'trend'
                  ? t('trendSub')
                  : view === 'both'
                    ? t('dailySubBoth')
                    : `${t('viewSpending') === 'รายจ่าย' && view === 'expense' ? 'รายจ่าย' : t('viewIncome')} ${fullMonth}`}
              </p>
            </div>
            <div className="chart-controls">
              <div className="segmented" role="group" aria-label="Timeframe">
                <button
                  type="button"
                  aria-pressed={range === 'daily'}
                  onClick={() => setRange('daily')}
                >
                  {t('rangeDaily')}
                </button>
                <button
                  type="button"
                  aria-pressed={range === 'trend'}
                  onClick={() => setRange('trend')}
                >
                  {t('range6m')}
                </button>
              </div>
              <div className="segmented" role="group" aria-label="Chart data">
                {VIEW_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={view === opt.key}
                    onClick={() => setView(opt.key)}
                  >
                    {opt.key === 'both' ? t('viewAll') : opt.key === 'expense' ? t('viewSpending') : t('viewIncome')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {range === 'trend' ? (
            trend.some((t) => t.income > 0 || t.expense > 0) ? (
              <>
                <dl className="chart-facts">
                  <div>
                    <dt>{t('thisMonth')}</dt>
                    <dd>{money(expense)}</dd>
                  </div>
                  {summary.previous && (
                    <div>
                      <dt>{t('previousMonth')} ({prevMonthShort})</dt>
                      <dd>{money(summary.previous.expense)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t('avg6mSpend')}</dt>
                    <dd>
                      {shortMoney(
                        trend.reduce((s, row) => s + row.expense, 0) /
                          Math.max(1, trend.filter((row) => row.expense > 0).length),
                      )}
                    </dd>
                  </div>
                </dl>
                <div className="bar-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={trend}
                      margin={{ top: 20, right: 6, left: 6, bottom: 0 }}
                      barCategoryGap="28%"
                    >
                      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                      <XAxis
                        dataKey="label"
                        axisLine={{ stroke: 'var(--color-border)' }}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)', fontFamily: 'JetBrains Mono, monospace' }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={42}
                        domain={[0, yTicks[yTicks.length - 1]]}
                        ticks={yTicks}
                        interval={0}
                        tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)', fontFamily: 'JetBrains Mono, monospace' }}
                        tickFormatter={compact}
                      />
                      <Tooltip
                        cursor={{ fill: 'var(--chart-cursor)' }}
                        content={({ active, payload, label }) =>
                          active && payload?.length ? (
                            <div className="chart-tooltip">
                              <span>{label}</span>
                              {payload.map((item) => (
                                <strong
                                  key={String(item.dataKey)}
                                  style={{ color: item.dataKey === 'income' ? 'var(--color-income)' : 'var(--color-foreground)' }}
                                >
                                  {item.dataKey === 'income' ? '+' : '−'}
                                  {money(Number(item.value))}
                                </strong>
                              ))}
                            </div>
                          ) : null
                        }
                      />
                      {(view === 'both' || view === 'income') && (
                        <Bar
                          dataKey="income"
                          fill={SERIES.income.color}
                          radius={[3, 3, 0, 0]}
                          maxBarSize={20}
                          isAnimationActive={false}
                        />
                      )}
                      {(view === 'both' || view === 'expense') && (
                        <Bar
                          dataKey="expense"
                          fill={SERIES.expense.color}
                          radius={[3, 3, 0, 0]}
                          maxBarSize={20}
                          isAnimationActive={false}
                        />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <p className="chart-empty">{t('noData6m')}</p>
            )
          ) : summary.count ? (
            <>
              <dl className="chart-facts">
                {view === 'both' ? (
                  <>
                    <div>
                      <dt>{t('income')}</dt>
                      <dd className="metric-positive">{money(income)}</dd>
                    </div>
                    <div>
                      <dt>{t('spending')}</dt>
                      <dd>{money(expense)}</dd>
                    </div>
                    {elapsed > 0 && (
                      <div>
                        <dt>{t('dailySpendAvg')}</dt>
                        <dd>{shortMoney(expense / elapsed)}</dd>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <dt>{t('total')}</dt>
                      <dd>{money(total)}</dd>
                    </div>
                    {view === 'expense' && elapsed > 0 && (
                      <div>
                        <dt>{t('dailyAvg')}</dt>
                        <dd>{shortMoney(total / elapsed)}</dd>
                      </div>
                    )}
                    {values[peak] > 0 && (
                      <div>
                        <dt>{t('peakDay')}</dt>
                        <dd>
                          {dayLabel(daily[peak].day)} · {shortMoney(values[peak])}
                        </dd>
                      </div>
                    )}
                  </>
                )}
              </dl>

              {total > 0 ? (
                <div className="bar-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={daily}
                      margin={{ top: 20, right: 6, left: 6, bottom: 0 }}
                      barCategoryGap="24%"
                    >
                      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                      <XAxis
                        dataKey="day"
                        ticks={ticks}
                        interval={0}
                        axisLine={{ stroke: 'var(--color-border)' }}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)', fontFamily: 'JetBrains Mono, monospace' }}
                        tickFormatter={(d) => String(d)}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={42}
                        domain={[0, yTicks[yTicks.length - 1]]}
                        ticks={yTicks}
                        interval={0}
                        tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)', fontFamily: 'JetBrains Mono, monospace' }}
                        tickFormatter={compact}
                      />
                      <Tooltip
                        cursor={{ fill: 'var(--chart-cursor)' }}
                        content={({ active, payload, label }) =>
                          active && payload?.length ? (
                            <div className="chart-tooltip">
                              <span>{dayLabel(Number(label))}</span>
                              {payload.map((item) => (
                                <strong
                                  key={String(item.dataKey)}
                                  style={{ color: item.dataKey === 'income' ? 'var(--color-income)' : 'var(--color-foreground)' }}
                                >
                                  {item.dataKey === 'income' ? '+' : '−'}
                                  {money(Number(item.value))}
                                </strong>
                              ))}
                            </div>
                          ) : null
                        }
                      />
                      {(view === 'both' || view === 'income') && (
                        <Bar
                          dataKey="income"
                          fill={SERIES.income.color}
                          radius={[3, 3, 0, 0]}
                          maxBarSize={view === 'both' ? 10 : 14}
                          isAnimationActive={false}
                        >
                          {view === 'income' && (
                            <LabelList
                              dataKey="income"
                              content={({ x, y, width, index }) =>
                                index === peak ? (
                                  <text
                                    x={Number(x) + Number(width) / 2}
                                    y={Number(y) - 8}
                                    textAnchor="middle"
                                    className="peak-label"
                                  >
                                    {compact(Math.round(values[peak]))}
                                  </text>
                                ) : null
                              }
                            />
                          )}
                        </Bar>
                      )}
                      {(view === 'both' || view === 'expense') && (
                        <Bar
                          dataKey="expense"
                          fill={SERIES.expense.color}
                          radius={[3, 3, 0, 0]}
                          maxBarSize={view === 'both' ? 10 : 14}
                          isAnimationActive={false}
                        >
                          {view === 'expense' && (
                            <LabelList
                              dataKey="expense"
                              content={({ x, y, width, index }) =>
                                index === peak ? (
                                  <text
                                    x={Number(x) + Number(width) / 2}
                                    y={Number(y) - 8}
                                    textAnchor="middle"
                                    className="peak-label"
                                  >
                                    {compact(Math.round(values[peak]))}
                                  </text>
                                ) : null
                              }
                            />
                          )}
                        </Bar>
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="chart-empty">
                  {view === 'income' ? t('noIncomeMonth') : t('noSpendingMonth')}
                </p>
              )}

              <div className="sr-only">
                <table>
                  <caption>Daily cashflow</caption>
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th>Income</th>
                      <th>Spending</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daily
                      .filter((d) => d.income > 0 || d.expense > 0)
                      .map((d) => (
                        <tr key={d.day}>
                          <td>{dayLabel(d.day)}</td>
                          <td>{money(d.income)}</td>
                          <td>{money(d.expense)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <Empty
              title={t('noDailyDataTitle')}
              text={t('noDailyDataText')}
              action={
                <button className="text-button" onClick={onAdd}>
                  <Plus size={15} strokeWidth={1.75} />
                  {t('addEntry')}
                </button>
              }
            />
          )}
        </section>

        <section className="card bento-categories" aria-labelledby="roster-title">
          <div className="section-heading">
            <div>
              <h2 id="roster-title">{t('categoriesTitle')}</h2>
              <p>
                {t('shareOfSpend')}
                {prevMonthShort ? ` · ${t('vs')} ${prevMonthShort}` : ''}
              </p>
            </div>
          </div>

          {pals.length ? (
            <ol className="category-rank-list">
              {pals.map((c, i) => {
                const share = expense ? (c.amount / expense) * 100 : 0
                const delta = c.delta_pct ?? null
                return (
                  <li key={c.name} className="category-rank-row">
                    <div className="category-rank-head">
                      <span className="category-rank-name">
                        <i className="cat-dot" style={{ background: c.color }} aria-hidden="true" />
                        <span>{catName(c.name)}</span>
                        {delta !== null && (
                          <em className={`cat-delta ${delta > 0 ? 'up' : 'down'}`}>
                            {delta > 0 ? `+${delta}%` : `${delta}%`}
                          </em>
                        )}
                      </span>
                      <span className="category-rank-val">
                        <strong>{shortMoney(c.amount)}</strong>
                        <small>{share < 1 ? '<1%' : `${Math.round(share)}%`}</small>
                      </span>
                    </div>
                    <div className="category-rank-track" aria-hidden="true">
                      <i
                        style={{
                          width: `${Math.min(share, 100)}%`,
                          background: i === 0 ? 'var(--color-foreground)' : 'var(--color-muted-foreground)',
                        }}
                      />
                    </div>
                  </li>
                )
              })}
            </ol>
          ) : (
            <Empty
              title={t('noCategoriesTitle')}
              text={t('noCategoriesText')}
            />
          )}

          {pals.length > 0 && resting.length > 0 && (
            <div className="resting-row">
              <h3>{t('unusedThisMonth')}</h3>
              <p>{resting.slice(0, 6).map((c) => catName(c.name)).join(' · ')}</p>
            </div>
          )}
        </section>
      </div>

      {/* Savings Goals Progress Strip */}
      {goals.length > 0 && (
        <section className="card overview-goals-card" aria-label={t('savingsOverviewTitle')}>
          <div className="upcoming-bills-head">
            <div className="overview-goals-heading">
              <span className="upcoming-bills-title">
                <PiggyBank size={15} strokeWidth={1.75} />
                {t('savingsOverviewTitle')}
              </span>
              <span className="overview-goals-total">
                {shortMoney(totalGoalSaved)} / {shortMoney(totalGoalTarget)} · {totalGoalPct}%
              </span>
            </div>
            {onManageGoals && (
              <button type="button" className="text-button" onClick={onManageGoals}>
                {t('manageGoals')}
                <ArrowRight size={14} strokeWidth={1.75} />
              </button>
            )}
          </div>
          <div className="overview-goals-grid">
            {featuredGoals.map((goal) => {
              const cur = Number(goal.current_amount)
              const tgt = Number(goal.target_amount)
              const pct = tgt > 0 ? Math.min(Math.round((cur / tgt) * 100), 100) : 0
              const done = cur >= tgt
              return (
                <button
                  key={goal.id}
                  type="button"
                  className="overview-goal-item"
                  onClick={onManageGoals}
                >
                  <div className="overview-goal-top">
                    <span className="overview-goal-name">
                      <i className="cat-dot" style={{ background: goal.color }} aria-hidden="true" />
                      <strong>{goal.name}</strong>
                    </span>
                    {done ? (
                      <span className="small-tag ok">
                        <Check size={10} strokeWidth={2.2} /> {t('reached')}
                      </span>
                    ) : (
                      <span className="overview-goal-pct">{pct}%</span>
                    )}
                  </div>
                  <div className="overview-goal-track" aria-hidden="true">
                    <i
                      style={{
                        width: `${pct}%`,
                        background: done ? 'var(--color-income)' : goal.color,
                      }}
                    />
                  </div>
                  <span className="overview-goal-nums">
                    {shortMoney(cur)} / {shortMoney(tgt)}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Document-style Recent Activity */}
      <section className="card recent-card">
        <div className="section-heading">
          <div>
            <h2>{t('recentActivity')}</h2>
            <p>
              {t('latestIn')} {fullMonth}
            </p>
          </div>
          <button className="text-button" onClick={onAll}>
            {t('allTransactions')}
            <ArrowRight size={15} strokeWidth={1.75} />
          </button>
        </div>
        {entries.length ? (
          <TransactionTable entries={entries.slice(0, 5)} categories={categories} onEdit={onEdit} />
        ) : (
          <Empty title={t('noEntriesTitle')} text={t('noEntriesText')} />
        )}
      </section>
    </div>
  )
}
