import { ChevronRight } from 'lucide-react'
import { Pal } from './components'
import type { Category, Entry } from './types'
import { money } from './utils'
import { useI18n } from './i18n'

export function TransactionTable({
  entries,
  categories,
  onEdit,
}: {
  entries: Entry[]
  categories: Category[]
  onEdit: (entry: Entry) => void
}) {
  const { t, locale, catName } = useI18n()
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{t('colMerchant')}</th>
            <th>{t('colCategory')}</th>
            <th>{t('colDate')}</th>
            <th className="amount-cell">{t('colAmount')}</th>
            <th>
              <span className="sr-only">{t('colActions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const cat = categories.find((c) => c.id === entry.category_id)
            const catLabel = catName(cat?.name || 'Other')
            return (
              <tr key={entry.id}>
                <td>
                  <div className="merchant-cell">
                    <span className="merchant-icon">
                      <Pal name={catLabel} color={cat?.color || '#787774'} size={28} />
                    </span>
                    <div>
                      <button className="merchant-name" onClick={() => onEdit(entry)}>
                        {entry.merchant}
                      </button>
                      <span className="merchant-detail">
                        <span className="merchant-category">{catLabel} · </span>
                        {entry.receipt_id
                          ? t('sourceSlip')
                          : entry.kind === 'income'
                            ? t('sourceIncome')
                            : t('sourceManual')}
                      </span>
                    </div>
                  </div>
                </td>
                <td>
                  <span className="category-pill">
                    <i style={{ background: cat?.color }} />
                    {catLabel}
                  </span>
                </td>
                <td className="date-cell">
                  {new Date(`${entry.date}T12:00:00`).toLocaleDateString(locale, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </td>
                <td className={`amount-cell ${entry.kind === 'income' ? 'positive' : ''}`}>
                  {entry.kind === 'income' ? '+' : '−'}
                  {money(entry.amount)}
                </td>
                <td>
                  <button
                    className="icon-button"
                    aria-label={`${t('editTransaction')} ${entry.merchant}`}
                    onClick={() => onEdit(entry)}
                  >
                    <ChevronRight size={15} strokeWidth={1.75} />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
