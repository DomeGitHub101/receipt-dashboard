import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { X, ArrowUpRight, LoaderCircle, Plus, Trash2, Download } from 'lucide-react'
import type { Category, Entry, EntryInput } from './types'
import { download } from './api'
import { today, message } from './utils'
import { useI18n } from './i18n'

// Moo Tang sculpted minimalist ceramic piggy bank icon (generated via Nano Banana).
export function BrandMark() {
  return <img className="brand-mark" src="/mootang-icon.png" alt="" aria-hidden="true" />
}

// Quiet minimalist category indicator: soft monochrome tile with a deliberate color dot.
export function Pal({
  name,
  color,
  size = 28,
  resting = false,
}: {
  name: string
  color: string
  size?: number
  resting?: boolean
}) {
  const accent = resting ? '#c9c8c4' : color || '#787774'
  return (
    <span
      className={`pal ${resting ? 'resting' : ''}`}
      style={{ width: size, height: size, ['--pal-color' as string]: accent }}
      title={name}
      aria-hidden="true"
    >
      <i className="pal-dot" />
    </span>
  )
}

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? 'light' : ''}`}>
      <BrandMark />
      <span>Koban</span>
    </div>
  )
}

export function Busy({ text }: { text?: string }) {
  const { t } = useI18n()
  return (
    <div className="busy" role="status">
      <LoaderCircle className="spin" size={23} />
      {text ?? t('loadingGeneric')}
    </div>
  )
}
export function ErrorBox({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="error-box">
      {error}
    </div>
  ) : null
}
export function Empty({
  title,
  text,
  action,
}: {
  title: string
  text: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true">
        —
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  )
}

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-content">
        <div className="section-heading">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function EntryForm({
  categories,
  initial,
  onSave,
  onCancel,
}: {
  categories: Category[]
  initial?: Partial<Entry>
  onSave: (data: EntryInput) => Promise<void>
  onCancel?: () => void
}) {
  const { t, locale, catName } = useI18n()
  const [form, setForm] = useState<EntryInput>({
    merchant: '',
    date: today(),
    amount: '',
    kind: 'expense',
    category_id: categories[0]?.id || '',
    receipt_id: null,
    notes: '',
    line_items: [],
    source: 'manual',
    reference_code: null,
    ...initial,
  })
  const [busy, setBusy] = useState(false)
  const isTransfer = form.source === 'bank_transfer'
  const [error, setError] = useState('')
  const update = <K extends keyof EntryInput>(key: K, value: EntryInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }))
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSave(form)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="entry-form" onSubmit={submit}>
      <ErrorBox error={error} />
      {isTransfer ? (
        <div className="notice">{t('slipTransferNotice')}</div>
      ) : (
        <div className="segmented" aria-label={t('txType')}>
          {(['expense', 'income'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={form.kind === kind}
              className={form.kind === kind ? 'active' : ''}
              onClick={() => update('kind', kind)}
            >
              {kind === 'expense' ? `↗ ${t('expense')}` : `↙ ${t('income')}`}
            </button>
          ))}
        </div>
      )}
      <label>
        {isTransfer ? t('merchantEditable') : t('colMerchant')}
        <input
          required
          maxLength={160}
          placeholder={isTransfer ? t('merchantPlaceholderTransfer') : t('merchantPlaceholderManual')}
          value={form.merchant}
          onChange={(e) => update('merchant', e.target.value)}
        />
      </label>
      <div className="form-grid">
        <label>
          {isTransfer ? t('amountTransferLabel') : t('amountThbLabel')}
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            max="999999999999.99"
            step="0.01"
            required
            placeholder="0.00"
            value={form.amount}
            onChange={(e) => update('amount', e.target.value)}
          />
        </label>
        <label>
          {isTransfer ? t('dateTransferLabel') : t('dateLabel')}
          <input
            type="date"
            required
            value={form.date}
            onChange={(e) => update('date', e.target.value)}
          />
        </label>
      </div>
      {isTransfer && (
        <>
          {form.date && (
            <p className="transfer-date">
              {new Date(`${form.date}T12:00:00`).toLocaleDateString(locale, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          )}
          <label>
            <span>{t('refCodeLabel')} <span className="optional">· {t('optional')}</span></span>
            <input
              minLength={8}
              maxLength={80}
              pattern="[A-Za-z0-9]+"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t('refCodePlaceholder')}
              value={form.reference_code || ''}
              onChange={(e) => update('reference_code', e.target.value)}
            />
          </label>
        </>
      )}
      <label>
        {t('categoryLabel')}
        <select
          aria-label={t('categoryLabel')}
          required
          value={form.category_id}
          onChange={(e) => update('category_id', e.target.value)}
        >
          <option value="" disabled>
            {t('selectCategory')}
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {catName(c.name)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('notesLabel')} <span className="optional">· {t('optional')}</span></span>
        <textarea
          maxLength={2000}
          rows={2}
          placeholder={t('notesPlaceholder')}
          value={form.notes}
          onChange={(e) => update('notes', e.target.value)}
        />
      </label>
      {!isTransfer && (
        <details className="line-items" open={form.line_items.length > 0}>
          <summary>{t('lineItems')} ({form.line_items.length})</summary>
          {form.line_items.map((item, index) => (
            <div className="line-item" key={index}>
              <input
                aria-label={`Item ${index + 1} name`}
                required
                maxLength={200}
                value={item.name}
                onChange={(e) =>
                  update(
                    'line_items',
                    form.line_items.map((v, i) =>
                      i === index ? { ...v, name: e.target.value } : v,
                    ),
                  )
                }
              />
              <input
                aria-label={`Item ${index + 1} amount`}
                type="number"
                min="0"
                step="0.01"
                required
                value={item.amount}
                onChange={(e) =>
                  update(
                    'line_items',
                    form.line_items.map((v, i) =>
                      i === index ? { ...v, amount: e.target.value } : v,
                    ),
                  )
                }
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove item ${index + 1}`}
                onClick={() =>
                  update(
                    'line_items',
                    form.line_items.filter((_, i) => i !== index),
                  )
                }
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="text-button"
            onClick={() => update('line_items', [...form.line_items, { name: '', amount: '' }])}
          >
            <Plus size={15} />
            {t('addLineItem')}
          </button>
        </details>
      )}
      {form.receipt_id && (
        <button
          type="button"
          className="text-button"
          onClick={async () => {
            try {
              await download(`/receipts/${form.receipt_id}/file`)
            } catch (e) {
              setError(message(e))
            }
          }}
        >
          <Download size={16} />
          {isTransfer ? t('downloadOriginalSlip') : t('downloadOriginalReceipt')}
        </button>
      )}
      <div className="form-actions">
        {onCancel && (
          <button type="button" className="button secondary" disabled={busy} onClick={onCancel}>
            {t('cancel')}
          </button>
        )}
        <button className="button primary" disabled={busy || !categories.length}>
          {busy ? <LoaderCircle size={17} className="spin" /> : <ArrowUpRight size={17} />}
          {busy ? t('saving') : isTransfer ? t('saveTransfer') : t('saveTransaction')}
        </button>
      </div>
    </form>
  )
}
