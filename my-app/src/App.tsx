import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import {
  ScanLine,
  LogOut,
  Menu,
  X,
  CheckCircle2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  Settings as SettingsIcon,
} from 'lucide-react'
import { api, restoreSession, signOut } from './api'
import type { Category, Entry, EntryInput, RecurringBill, SavingsGoal, Summary, User } from './types'
import { Brand, Busy, EntryForm, ErrorBox, Modal } from './components'
import { message, today } from './utils'
import { useTheme } from './theme'
import { useI18n } from './i18n'
import Auth from './Auth'
const Dashboard = lazy(() => import('./Dashboard'))
import Transactions from './Transactions'
import Upload from './Upload'
import Categories from './Categories'
import Budgets from './Budgets'
import Recurring from './Recurring'
import Goals from './Goals'
import Settings from './Settings'
import EmailAction from './EmailAction'
import './App.css'

type Page = 'overview' | 'transactions' | 'upload' | 'budgets' | 'recurring' | 'goals' | 'categories' | 'settings'

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function App() {
  const [emailAction, setEmailAction] = useState(() => {
    const params = new URLSearchParams(window.location.hash.slice(1))
    const action = params.has('reset') ? 'reset' : params.has('verify') ? 'verify' : null
    return action ? { action: action as 'reset' | 'verify', token: params.get(action)! } : null
  })
  useEffect(() => {
    if (emailAction) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [emailAction])
  const [user, setUser] = useState<User | null>(null)
  const [booting, setBooting] = useState(true)
  const [page, setPage] = useState<Page>('overview')
  const [categories, setCategories] = useState<Category[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([])
  const [goals, setGoals] = useState<SavingsGoal[]>([])
  const [month, setMonth] = useState(today().slice(0, 7))
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [editing, setEditing] = useState<Partial<Entry> | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const { isDark, toggle: toggleTheme } = useTheme()
  const { lang, locale, toggleLang, t } = useI18n()

  const primaryNav: { id: Page; label: string }[] = [
    { id: 'overview', label: t('navOverview') },
    { id: 'transactions', label: t('navTransactions') },
    { id: 'budgets', label: t('navBudgets') },
    { id: 'recurring', label: t('navBills') },
    { id: 'goals', label: t('navGoals') },
    { id: 'categories', label: t('navCategories') },
  ]

  useEffect(() => {
    let active = true
    restoreSession()
      .then((s) => {
        if (active) setUser(s.user)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setBooting(false)
      })
    const expired = () => {
      setMobileNav(false)
      setUser(null)
      setEditing(null)
      setSummary(null)
      setEntries([])
      setCategories([])
      setRecurringBills([])
      setGoals([])
    }
    window.addEventListener('session-expired', expired)
    return () => {
      active = false
      window.removeEventListener('session-expired', expired)
    }
  }, [])

  const loadCategories = useCallback(async () => {
    setCategories(await api<Category[]>('/categories'))
  }, [])

  const loadGoals = useCallback(async () => {
    try {
      setGoals(await api<SavingsGoal[]>('/goals'))
    } catch {
      // Non-blocking secondary refresh.
    }
  }, [])

  useEffect(() => {
    if (!user) return
    let active = true
    setLoading(true)
    setError('')
    const [year, m] = month.split('-').map(Number)
    const last = new Date(year, m, 0).getDate()
    Promise.all([
      api<Category[]>('/categories'),
      api<Summary>(`/dashboard/summary?month=${month}`),
      api<Entry[]>(`/transactions?start=${month}-01&end=${month}-${last}`),
      api<RecurringBill[]>('/recurring').catch(() => [] as RecurringBill[]),
      api<SavingsGoal[]>('/goals').catch(() => [] as SavingsGoal[]),
    ])
      .then(([cats, sum, items, bills, goalList]) => {
        if (active) {
          setCategories(cats)
          setSummary(sum)
          setEntries(items)
          setRecurringBills(bills)
          setGoals(goalList)
        }
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user, month, revision])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4200)
    return () => clearTimeout(timer)
  }, [toast])

  // Quiet keyboard shortcuts: S = Scan slip, N = New entry (ignored while typing or in dialogs).
  useEffect(() => {
    if (!user) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || editing) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        setPage('upload')
        setMobileNav(false)
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setEditing({})
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [user, editing])

  function navigate(next: Page) {
    setPage(next)
    setMobileNav(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  async function logRecurringFromOverview(bill: RecurringBill) {
    try {
      await api(`/recurring/${bill.id}/log`, {
        method: 'POST',
        body: JSON.stringify({ month }),
      })
      setRevision((r) => r + 1)
      setToast(lang === 'th' ? `ลงบัญชี "${bill.name}" แล้ว` : `Logged "${bill.name}".`)
    } catch (e) {
      setError(message(e))
    }
  }

  async function save(data: EntryInput) {
    await api(editing?.id ? `/transactions/${editing.id}` : '/transactions', {
      method: editing?.id ? 'PUT' : 'POST',
      body: JSON.stringify(data),
    })
    setEditing(null)
    setRevision((r) => r + 1)
    setToast(t('txSaved'))
  }

  async function remove() {
    if (!editing?.id) return
    setBusy(true)
    try {
      await api(`/transactions/${editing.id}`, { method: 'DELETE' })
      setDeleting(false)
      setEditing(null)
      setRevision((r) => r + 1)
      setToast(t('txDeleted'))
    } catch (e) {
      setError(message(e))
      setDeleting(false)
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    try {
      await signOut()
      setMobileNav(false)
      setUser(null)
      setSummary(null)
      setEntries([])
      setCategories([])
      setRecurringBills([])
      setGoals([])
      setPage('overview')
      setEditing(null)
      setToast('')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  if (emailAction) return <EmailAction {...emailAction} onDone={() => setEmailAction(null)} />
  if (booting)
    return (
      <div className="boot-screen">
        <Brand />
        <Busy text={t('loadingWorkspace')} />
      </div>
    )
  if (!user)
    return (
      <Auth
        onAuth={(u) => {
          setMobileNav(false)
          setUser(u)
          setPage('overview')
          setRevision((r) => r + 1)
        }}
      />
    )

  const titles: Record<Page, string> = {
    overview: t('titleOverview'),
    transactions: t('titleTransactions'),
    upload: t('titleUpload'),
    budgets: t('titleBudgets'),
    recurring: t('titleBills'),
    goals: t('titleGoals'),
    settings: t('titleSettings'),
    categories: t('titleCategories'),
  }
  const subtitles: Record<Page, string> = {
    overview: t('subOverview'),
    transactions: t('subTransactions'),
    upload: t('subUpload'),
    budgets: t('subBudgets'),
    recurring: t('subBills'),
    goals: t('subGoals'),
    settings: t('subSettings'),
    categories: t('subCategories'),
  }
  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleString(locale, {
    month: 'long',
    year: 'numeric',
  })

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {t('skipToContent')}
      </a>

      <header className="site-header">
        <div className="header-inner">
          <div className="header-left">
            <button
              type="button"
              className="brand-button"
              onClick={() => navigate('overview')}
              aria-label="Go to Overview"
            >
              <Brand />
            </button>

            <nav className="top-nav" aria-label="Main navigation">
              {primaryNav.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`top-nav-item ${page === item.id ? 'active' : ''}`}
                  aria-current={page === item.id ? 'page' : undefined}
                  onClick={() => navigate(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="header-right">
            <button
              type="button"
              className={`button primary header-scan-btn ${page === 'upload' ? 'active-route' : ''}`}
              onClick={() => navigate('upload')}
            >
              <ScanLine size={15} strokeWidth={1.75} />
              {t('scanSlip')}
              <kbd className="kbd-dark">S</kbd>
            </button>

            <button
              type="button"
              className="lang-toggle"
              aria-label={lang === 'th' ? 'Switch language to English' : 'เปลี่ยนเป็นภาษาไทย'}
              onClick={toggleLang}
            >
              {lang === 'th' ? 'EN' : 'TH'}
            </button>

            <button
              type="button"
              className="icon-button"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Light mode' : 'Dark mode'}
              onClick={toggleTheme}
            >
              {isDark ? <Sun size={17} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
            </button>

            <button
              type="button"
              className={`icon-button ${page === 'settings' ? 'active-icon' : ''}`}
              aria-label={t('navSettings')}
              title={t('navSettings')}
              onClick={() => navigate('settings')}
            >
              <SettingsIcon size={17} strokeWidth={1.75} />
            </button>

            <button
              type="button"
              className="icon-button desktop-only"
              aria-label={t('signOut')}
              title={`${t('signOut')} (${user.name})`}
              onClick={logout}
              disabled={busy}
            >
              <LogOut size={16} strokeWidth={1.75} />
            </button>

            <button
              type="button"
              className="icon-button mobile-only"
              aria-label={mobileNav ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileNav}
              onClick={() => setMobileNav((v) => !v)}
            >
              {mobileNav ? <X size={19} strokeWidth={1.75} /> : <Menu size={19} strokeWidth={1.75} />}
            </button>
          </div>
        </div>

        {mobileNav && (
          <div className="mobile-drawer" role="dialog" aria-label="Navigation menu">
            <nav aria-label="Mobile navigation">
              {[...primaryNav, { id: 'upload' as Page, label: t('scanSlip') }, { id: 'settings' as Page, label: t('navSettings') }].map(
                (item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`mobile-nav-item ${page === item.id ? 'active' : ''}`}
                    aria-current={page === item.id ? 'page' : undefined}
                    onClick={() => navigate(item.id)}
                  >
                    {item.label}
                  </button>
                ),
              )}
            </nav>
            <div className="mobile-drawer-footer">
              <span>{user.name}</span>
              <button type="button" className="text-button" onClick={logout} disabled={busy}>
                <LogOut size={14} strokeWidth={1.75} />
                {t('signOut')}
              </button>
            </div>
          </div>
        )}
      </header>

      <main id="main-content" className="main-content" key={page}>
        {page !== 'overview' && (
          <div className="page-heading">
            <div>
              <h1>{titles[page]}</h1>
              <p>{subtitles[page]}</p>
            </div>
            {(page === 'budgets' || page === 'recurring') && (
              <div className="month-stepper">
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Previous month"
                  onClick={() => setMonth((m) => shiftMonth(m, -1))}
                >
                  <ChevronLeft size={16} strokeWidth={1.75} />
                </button>
                <label className="month-picker">
                  <span className="sr-only">Budget month</span>
                  <input
                    type="month"
                    value={month}
                    min="2000-01"
                    max="2100-12"
                    onChange={(e) => {
                      if (e.target.value) setMonth(e.target.value)
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Next month"
                  onClick={() => setMonth((m) => shiftMonth(m, 1))}
                >
                  <ChevronRight size={16} strokeWidth={1.75} />
                </button>
              </div>
            )}
          </div>
        )}

        <ErrorBox error={error} />
        {error && (
          <button className="text-button" onClick={() => setRevision((r) => r + 1)}>
            {t('retryLoading')}
          </button>
        )}

        {page === 'overview' && (
          <>
            <div className="overview-toolbar">
              <div className="month-stepper">
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Previous month"
                  onClick={() => setMonth((m) => shiftMonth(m, -1))}
                >
                  <ChevronLeft size={16} strokeWidth={1.75} />
                </button>
                <label className="month-picker">
                  <span className="sr-only">Dashboard month</span>
                  <input
                    type="month"
                    value={month}
                    min="2000-01"
                    max="2100-12"
                    aria-label={monthLabel}
                    onChange={(e) => {
                      if (e.target.value) setMonth(e.target.value)
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Next month"
                  onClick={() => setMonth((m) => shiftMonth(m, 1))}
                >
                  <ChevronRight size={16} strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="skeleton-overview" aria-busy="true" aria-label="Loading monthly summary">
                <div className="skeleton-block hero" />
                <div className="bento-grid">
                  <div className="skeleton-block chart" />
                  <div className="skeleton-block list" />
                </div>
              </div>
            ) : (
              summary && (
                <Suspense fallback={<Busy text={t('loadingOverview')} />}>
                  <Dashboard
                    summary={summary}
                    month={month}
                    entries={entries}
                    categories={categories}
                    recurringBills={recurringBills}
                    goals={goals}
                    onLogBill={logRecurringFromOverview}
                    onManageBills={() => navigate('recurring')}
                    onManageGoals={() => navigate('goals')}
                    onScan={() => navigate('upload')}
                    onAdd={() => setEditing({})}
                    onAll={() => navigate('transactions')}
                    onEdit={setEditing}
                  />
                </Suspense>
              )
            )}
          </>
        )}

        {page === 'transactions' && (
          <Transactions
            categories={categories}
            revision={revision}
            onAdd={() => setEditing({})}
            onEdit={setEditing}
          />
        )}
        {page === 'upload' && (
          <Upload
            categories={categories}
            onSaved={() => {
              setRevision((r) => r + 1)
              navigate('transactions')
            }}
          />
        )}
        {page === 'categories' && (
          <Categories
            categories={categories}
            onChange={async () => {
              await loadCategories()
              setRevision((r) => r + 1)
            }}
            notify={setToast}
          />
        )}
        {page === 'budgets' && (
          <Budgets
            month={month}
            revision={revision}
            onSaved={() => {
              setRevision((r) => r + 1)
              setToast(t('budgetSaved'))
            }}
          />
        )}
        {page === 'recurring' && (
          <Recurring
            month={month}
            categories={categories}
            onLogged={() => setRevision((r) => r + 1)}
            notify={setToast}
          />
        )}
        {page === 'goals' && <Goals notify={setToast} onChanged={loadGoals} />}
        {page === 'settings' && <Settings onUser={setUser} />}
      </main>

      {page !== 'upload' && (
        <div className="scan-dock">
          <button className="button primary" onClick={() => navigate('upload')}>
            <ScanLine size={17} strokeWidth={1.75} />
            {t('scanSlip')}
          </button>
        </div>
      )}

      <footer className="app-footer">
        <span>Koban</span>
        <span>{t('footerTagline')}</span>
      </footer>

      {editing && (
        <Modal
          title={editing.id ? t('editTransaction') : t('newTransaction')}
          onClose={() => {
            if (!busy) {
              setEditing(null)
              setDeleting(false)
            }
          }}
        >
          <EntryForm
            categories={categories}
            initial={editing}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
          {editing.id && !deleting && (
            <button
              className="text-button danger-text delete-entry"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={15} strokeWidth={1.75} />
              {t('deleteTransaction')}
            </button>
          )}
          {deleting && (
            <div className="delete-confirm">
              <p>{t('deleteConfirm')}</p>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setDeleting(false)}
              >
                {t('cancel')}
              </button>
              <button className="button danger" disabled={busy} onClick={remove}>
                {busy ? t('deleting') : t('delete')}
              </button>
            </div>
          )}
        </Modal>
      )}

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={16} strokeWidth={1.75} />
          {toast}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast('')}
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>
      )}
    </div>
  )
}
