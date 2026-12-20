import { useEffect, useState } from 'react'
import { Search, SlidersHorizontal, Download, Plus, X } from 'lucide-react'
import type { Category, Entry } from './types'
import { api, download } from './api'
import { Busy, Empty, ErrorBox } from './components'
import { message, money } from './utils'
import { useI18n } from './i18n'
import { TransactionTable } from './TransactionTable'

export default function Transactions({
  categories,
  onEdit,
  onAdd,
  revision,
}: {
  categories: Category[]
  onEdit: (entry: Entry) => void
  onAdd: () => void
  revision: number
}) {
  const { t, lang, catName } = useI18n()
  const [filters, setFilters] = useState({
    merchant: '',
    category_id: '',
    start: '',
    end: '',
    minimum: '',
    maximum: '',
    kind: '',
  })
  const [advanced, setAdvanced] = useState(false)
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [reload, setReload] = useState(0)
  const [page, setPage] = useState(1)
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()
  const invalid =
    filters.start && filters.end && filters.start > filters.end
      ? t('errDateOrder')
      : filters.minimum && filters.maximum && Number(filters.minimum) > Number(filters.maximum)
        ? t('errAmountOrder')
        : ''
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const timer = setTimeout(() => {
      if (invalid) {
        setEntries([])
        setError(invalid)
        setLoading(false)
        return
      }
      setError('')
      api<Entry[]>(`/transactions?${query}`)
        .then((data) => {
          if (!cancelled) {
            setEntries(data)
            setPage(1)
          }
        })
        .catch((e) => {
          if (!cancelled) setError(message(e))
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, revision, invalid, reload])
  async function exportFile(format: 'csv' | 'xlsx') {
    setExporting(true)
    setError('')
    try {
      await download(`/transactions/export/${format}?${query}`, `koban-transactions.${format}`)
    } catch (e) {
      setError(message(e))
    } finally {
      setExporting(false)
    }
  }
  const update = (key: keyof typeof filters, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }))
  const total = entries.reduce(
    (sum, entry) => sum + (entry.kind === 'income' ? 1 : -1) * Number(entry.amount),
    0,
  )
  return (
    <section className="card transactions-card">
      <div className="section-heading">
        <div>
          <h2>{t('allTxHeading')}</h2>
          <p>{t('allTxSub')}</p>
        </div>
        <button className="button secondary" onClick={onAdd}>
          <Plus size={17} />
          {t('addTransaction')}
        </button>
      </div>
      <div className="filter-bar">
        <div className="search-input">
          <Search size={17} />
          <input
            aria-label={t('searchPlaceholder')}
            placeholder={t('searchPlaceholder')}
            value={filters.merchant}
            onChange={(e) => update('merchant', e.target.value)}
          />
        </div>
        <select
          aria-label={t('colCategory')}
          value={filters.category_id}
          onChange={(e) => update('category_id', e.target.value)}
        >
          <option value="">{t('allCategories')}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {catName(c.name)}
            </option>
          ))}
        </select>
        <button
          className={`button secondary ${advanced ? 'selected' : ''}`}
          aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}
        >
          <SlidersHorizontal size={16} />
          {t('filtersBtn')}
        </button>
      </div>
      {advanced && (
        <div className="advanced-filters">
          <label>
            {t('fromDate')}
            <input
              type="date"
              value={filters.start}
              onChange={(e) => update('start', e.target.value)}
            />
          </label>
          <label>
            {t('toDate')}
            <input
              type="date"
              value={filters.end}
              onChange={(e) => update('end', e.target.value)}
            />
          </label>
          <label>
            {t('minThb')}
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="0"
              value={filters.minimum}
              onChange={(e) => update('minimum', e.target.value)}
            />
          </label>
          <label>
            {t('maxThb')}
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder={t('noLimit')}
              value={filters.maximum}
              onChange={(e) => update('maximum', e.target.value)}
            />
          </label>
          <label>
            {t('txType')}
            <select value={filters.kind} onChange={(e) => update('kind', e.target.value)}>
              <option value="">{t('allTypes')}</option>
              <option value="income">{t('income')}</option>
              <option value="expense">{t('expense')}</option>
            </select>
          </label>
        </div>
      )}
      <div className="results-bar">
        <span>
          <span>
            {loading
              ? t('loadingGeneric')
              : lang === 'th'
                ? `${entries.length} รายการ`
                : `${entries.length} transaction${entries.length === 1 ? '' : 's'}`}
          </span>
          {!!query && (
            <button
              className="text-button"
              onClick={() =>
                setFilters({
                  merchant: '',
                  category_id: '',
                  start: '',
                  end: '',
                  minimum: '',
                  maximum: '',
                  kind: '',
                })
              }
            >
              <X size={13} />
              {t('clearFilters')}
            </button>
          )}
        </span>
        <div className="export-buttons">
          <Download size={15} />
          <button disabled={loading || exporting || !!invalid} onClick={() => exportFile('csv')}>
            CSV
          </button>
          <i />
          <button disabled={loading || exporting || !!invalid} onClick={() => exportFile('xlsx')}>
            Excel
          </button>
        </div>
      </div>
      <ErrorBox error={error} />
      {loading ? (
        <Busy />
      ) : error ? (
        <button className="button secondary" onClick={() => setReload((r) => r + 1)}>
          {t('tryAgain')}
        </button>
      ) : entries.length ? (
        <TransactionTable
          entries={entries.slice((page - 1) * 10, page * 10)}
          categories={categories}
          onEdit={onEdit}
        />
      ) : (
        <Empty
          title={query ? t('noMatchingTitle') : t('noTxYetTitle')}
          text={query ? t('noMatchingText') : t('noTxYetText')}
          action={
            !query && (
              <button className="text-button" onClick={onAdd}>
                <Plus size={16} />
                {t('addTransaction')}
              </button>
            )
          }
        />
      )}
      <div className="table-footer">
        <span>
          {t('netMatching')} <strong>{money(total)}</strong>
        </span>
        <div>
          <button
            className="button secondary"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t('previousPage')}
          </button>
          <span>
            {page} / {Math.max(1, Math.ceil(entries.length / 10))}
          </span>
          <button
            className="button secondary"
            disabled={page * 10 >= entries.length}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('nextPage')}
          </button>
        </div>
      </div>
    </section>
  )
}
