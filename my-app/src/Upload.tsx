import { useEffect, useRef, useState } from 'react'
import {
  UploadCloud,
  Camera,
  FileImage,
  Check,
  ScanLine,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  Lightbulb,
  LoaderCircle,
  X,
  Plus,
  CheckCheck,
} from 'lucide-react'
import { api } from './api'
import { Busy, EntryForm, ErrorBox } from './components'
import { message, money } from './utils'
import { useI18n } from './i18n'
import type { Category, EntryInput, Scan } from './types'

type BatchStatus = 'pending' | 'scanning' | 'ready' | 'saving' | 'saved' | 'error'
type BatchItem = {
  id: string
  file: File
  preview: string
  status: BatchStatus
  scan: Scan | null
  error: string
}

const MAX_BATCH = 15

export default function Upload({
  categories,
  onSaved,
}: {
  categories: Category[]
  onSaved: () => void
}) {
  const { t, catName } = useI18n()
  const [queue, setQueue] = useState<BatchItem[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [revealPreview, setRevealPreview] = useState(false)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [batchError, setBatchError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const processingRef = useRef(false)
  const urlsRef = useRef<string[]>([])

  // Revoke object URLs on unmount.
  useEffect(() => {
    const urls = urlsRef.current
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  const active = queue.find((item) => item.id === activeId) || queue[0] || null
  const defaultCategoryId =
    categories.find((c) => c.name === 'Other')?.id || categories[0]?.id || ''

  // Sequentially scan pending items in the queue so local OCR stays responsive.
  useEffect(() => {
    const next = queue.find((item) => item.status === 'pending')
    if (!next || processingRef.current) return
    processingRef.current = true
    const targetId = next.id
    setQueue((prev) =>
      prev.map((item) => (item.id === targetId ? { ...item, status: 'scanning', error: '' } : item)),
    )
    const data = new FormData()
    data.append('file', next.file)
    api<Scan>('/receipts/upload', { method: 'POST', body: data })
      .then((scan) => {
        setQueue((prev) =>
          prev.map((item) => (item.id === targetId ? { ...item, status: 'ready', scan } : item)),
        )
      })
      .catch((e) => {
        setQueue((prev) =>
          prev.map((item) =>
            item.id === targetId ? { ...item, status: 'error', error: message(e) } : item,
          ),
        )
      })
      .finally(() => {
        processingRef.current = false
      })
  }, [queue])

  function enqueueFiles(fileList: FileList | File[] | null | undefined) {
    if (!fileList) return
    setBatchError('')
    const incoming = Array.from(fileList)
    if (!incoming.length) return
    const remainingSlots = MAX_BATCH - queue.length
    if (remainingSlots <= 0) {
      setBatchError(`${t('queueLimitPrefix')} ${MAX_BATCH} ${t('queueLimitSuffix')}`)
      return
    }
    const accepted: BatchItem[] = []
    const rejected: string[] = []
    for (const file of incoming.slice(0, remainingSlots)) {
      if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) {
        rejected.push(`${file.name}: ${t('fileTypeOnly')}`)
        continue
      }
      if (file.size > 10 * 1024 * 1024) {
        rejected.push(`${file.name}: ${t('fileTooLarge')}`)
        continue
      }
      const preview = URL.createObjectURL(file)
      urlsRef.current.push(preview)
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        preview,
        status: 'pending',
        scan: null,
        error: '',
      })
    }
    if (rejected.length) setBatchError(rejected.join(' · '))
    if (accepted.length) {
      setQueue((prev) => [...prev, ...accepted])
      setActiveId((cur) => cur || accepted[0].id)
      setRevealPreview(false)
    }
    if (input.current) input.current.value = ''
    if (camera.current) camera.current.value = ''
  }

  function removeItem(id: string) {
    setQueue((prev) => {
      const next = prev.filter((item) => item.id !== id)
      if (activeId === id) setActiveId(next[0]?.id || null)
      return next
    })
  }

  function retryItem(id: string) {
    setBatchError('')
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status: 'pending', error: '', scan: null } : item,
      ),
    )
    setActiveId(id)
  }

  function retryAllFailed() {
    setBatchError('')
    setQueue((prev) =>
      prev.map((item) =>
        item.status === 'error' ? { ...item, status: 'pending', error: '', scan: null } : item,
      ),
    )
  }

  function resetAll() {
    setQueue([])
    setActiveId(null)
    setRevealPreview(false)
    setBatchError('')
  }

  async function saveSingle(itemId: string, data: EntryInput) {
    setQueue((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, status: 'saving', error: '' } : item)),
    )
    try {
      await api('/transactions', { method: 'POST', body: JSON.stringify(data) })
      setQueue((prev) => {
        const updated = prev.map((item) =>
          item.id === itemId ? { ...item, status: 'saved' as const } : item,
        )
        const nextReady = updated.find((item) => item.id !== itemId && item.status === 'ready')
        if (nextReady) {
          setActiveId(nextReady.id)
          setRevealPreview(false)
        }
        return updated
      })
    } catch (e) {
      setQueue((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, status: 'ready', error: message(e) } : item,
        ),
      )
      throw e
    }
  }

  async function saveAllReady() {
    const readyItems = queue.filter(
      (item) => item.status === 'ready' && item.scan && item.scan.date && item.scan.amount,
    )
    if (!readyItems.length || bulkSaving) return
    setBulkSaving(true)
    setBatchError('')
    let failedCount = 0
    for (const item of readyItems) {
      const scan = item.scan!
      try {
        await saveSingle(item.id, {
          merchant: scan.recipient || scan.merchant || 'Bank transfer',
          date: scan.date!,
          amount: scan.amount!,
          kind: 'expense',
          category_id: scan.suggested_category_id || defaultCategoryId,
          receipt_id: scan.receipt_id,
          notes: '',
          line_items: scan.line_items || [],
          source: 'bank_transfer',
          reference_code: scan.reference_code,
        })
      } catch {
        failedCount += 1
      }
    }
    if (failedCount > 0) {
      setBatchError(`${failedCount} ${t('slipsNeedReviewSuffix')}`)
    }
    setBulkSaving(false)
  }

  const savedCount = queue.filter((i) => i.status === 'saved').length
  const errorCount = queue.filter((i) => i.status === 'error').length
  const readyCompleteCount = queue.filter(
    (i) => i.status === 'ready' && i.scan && i.scan.date && i.scan.amount,
  ).length
  const allSaved = queue.length > 0 && savedCount === queue.length
  const stepIndex = allSaved ? 2 : queue.some((i) => i.status === 'ready' || i.status === 'saved') ? 1 : 0

  return (
    <>
      <div className="scan-steps">
        {[t('stepUpload'), t('stepReview'), t('stepSave')].map((step, index) => (
          <div key={step} className={stepIndex >= index ? 'active' : ''}>
            <span>{stepIndex > index ? <Check size={14} strokeWidth={2} /> : `0${index + 1}`}</span>
            {step}
            {index < 2 && <i />}
          </div>
        ))}
      </div>

      {allSaved ? (
        <section className="card saved-state">
          <span className="saved-check">
            <Check size={28} strokeWidth={1.75} />
          </span>
          <h2>
            {savedCount === 1 ? t('txSavedSingle') : `${savedCount} ${t('slipsSavedSuffix')}`}
          </h2>
          <p>{t('savedSummaryDesc')}</p>
          <div>
            <button className="button secondary" onClick={resetAll}>
              <ScanLine size={16} strokeWidth={1.75} />
              {t('scanMoreSlips')}
            </button>
            <button className="button primary" onClick={onSaved}>
              {t('viewTransactions')}
              <ArrowRight size={16} strokeWidth={1.75} />
            </button>
          </div>
        </section>
      ) : (
        <div className="upload-grid">
          <section className="card upload-card">
            <div className="section-heading">
              <div>
                <h2>{t('uploadHeading')}</h2>
                <p>
                  {t('uploadSubPrefix')} {MAX_BATCH} {t('uploadSubSuffix')}
                </p>
              </div>
              {queue.length > 0 && (
                <button type="button" className="text-button" onClick={resetAll}>
                  <RotateCcw size={14} strokeWidth={1.75} />
                  {t('clearAll')}
                </button>
              )}
            </div>

            <input
              ref={input}
              type="file"
              multiple
              accept="image/jpeg,image/png,application/pdf"
              className="sr-only"
              aria-label={t('chooseSlipsBtn')}
              onChange={(e) => enqueueFiles(e.target.files)}
            />
            <input
              ref={camera}
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              className="sr-only"
              aria-label={t('takePhoto')}
              onChange={(e) => enqueueFiles(e.target.files)}
            />

            <ErrorBox error={batchError} />

            {queue.length === 0 ? (
              <div
                className={`dropzone ${dragging ? 'dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  enqueueFiles(e.dataTransfer.files)
                }}
              >
                <span className="upload-icon">
                  <UploadCloud size={26} strokeWidth={1.75} />
                </span>
                <h3>{t('dropzoneTitle')}</h3>
                <p>{t('dropzoneSub')}</p>
                <button type="button" className="button primary" onClick={() => input.current?.click()}>
                  {t('chooseSlipsBtn')}
                  <ArrowRight size={15} strokeWidth={1.75} />
                </button>
                <small>
                  {t('dropzoneHint')} {MAX_BATCH} {t('filesWord')}
                </small>
              </div>
            ) : (
              <div className="batch-stack">
                {/* Queue list */}
                <div className="batch-header">
                  <span>
                    {t('slipQueue')} ({savedCount}/{queue.length} {t('savedCountWord')})
                  </span>
                  <div className="batch-header-actions">
                    <button
                      type="button"
                      className="button secondary batch-add-btn"
                      onClick={() => input.current?.click()}
                      disabled={queue.length >= MAX_BATCH}
                    >
                      <Plus size={14} strokeWidth={1.75} />
                      {t('addSlips')}
                    </button>
                    {errorCount > 1 && (
                      <button
                        type="button"
                        className="button secondary batch-add-btn"
                        onClick={retryAllFailed}
                      >
                        <RotateCcw size={13} strokeWidth={1.75} />
                        {t('retryFailed')} ({errorCount})
                      </button>
                    )}
                    {readyCompleteCount > 1 && (
                      <button
                        type="button"
                        className="button primary batch-add-btn"
                        onClick={saveAllReady}
                        disabled={bulkSaving}
                      >
                        {bulkSaving ? (
                          <LoaderCircle size={14} className="spin" />
                        ) : (
                          <CheckCheck size={14} strokeWidth={1.75} />
                        )}
                        {t('saveAll')} ({readyCompleteCount})
                      </button>
                    )}
                  </div>
                </div>

                <ul className="batch-list">
                  {queue.map((item) => {
                    const isSelected = active?.id === item.id
                    return (
                      <li key={item.id} className={`batch-item ${isSelected ? 'selected' : ''}`}>
                        <button
                          type="button"
                          className="batch-item-main"
                          onClick={() => {
                            setActiveId(item.id)
                            setRevealPreview(false)
                          }}
                        >
                          <span className="batch-item-name">{item.file.name}</span>
                          <span className={`batch-pill ${item.status}`}>
                            {item.status === 'pending' && t('statusQueued')}
                            {item.status === 'scanning' && (
                              <>
                                <LoaderCircle size={11} className="spin" /> {t('statusScanning')}
                              </>
                            )}
                            {item.status === 'ready' &&
                              (item.scan?.amount ? money(item.scan.amount) : t('statusNeedsReview'))}
                            {item.status === 'saving' && t('saving')}
                            {item.status === 'saved' && (
                              <>
                                <Check size={11} strokeWidth={2.2} /> {t('statusSaved')}
                              </>
                            )}
                            {item.status === 'error' && t('statusError')}
                          </span>
                        </button>
                        {item.status === 'error' && (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`${t('retryScan')} ${item.file.name}`}
                            title={t('retryScan')}
                            onClick={() => retryItem(item.id)}
                          >
                            <RotateCcw size={13} strokeWidth={1.75} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`${t('removeFromQueue')} ${item.file.name}`}
                          onClick={() => removeItem(item.id)}
                          disabled={item.status === 'scanning' || item.status === 'saving'}
                        >
                          <X size={14} strokeWidth={1.75} />
                        </button>
                      </li>
                    )
                  })}
                </ul>

                {/* Selected slip preview */}
                {active && (
                  <div className="receipt-preview">
                    {!revealPreview ? (
                      <div className="private-preview">
                        <ShieldCheck size={30} strokeWidth={1.5} />
                        <strong>{t('previewHiddenTitle')}</strong>
                        <p>{t('previewHiddenSub')}</p>
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => setRevealPreview(true)}
                        >
                          {t('showPreview')}
                        </button>
                      </div>
                    ) : active.file.type === 'application/pdf' ? (
                      <div className="pdf-preview">
                        <FileImage size={40} strokeWidth={1.5} />
                        <strong>{active.file.name}</strong>
                        <p>PDF · {(active.file.size / 1024).toFixed(0)} KB</p>
                      </div>
                    ) : (
                      <img src={active.preview} alt={active.file.name} />
                    )}
                    <div className="preview-footer">
                      <span>{revealPreview ? active.file.name : t('privateSlip')}</span>
                      {revealPreview && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setRevealPreview(false)}
                        >
                          {t('hidePreview')}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="button secondary camera-button"
              onClick={() => camera.current?.click()}
            >
              <Camera size={16} strokeWidth={1.75} />
              {t('takePhoto')}
            </button>

            <div className="upload-tip">
              <span className="tip-bulb">
                <Lightbulb size={17} strokeWidth={1.75} />
              </span>
              <div>
                <strong>{t('tipTitle')}</strong>
                <p>{t('tipBody')}</p>
              </div>
            </div>
            <div className="privacy-note">
              <ShieldCheck size={15} strokeWidth={1.75} />
              {t('processedLocally')}
            </div>
          </section>

          <section className="card review-card">
            <div className="section-heading">
              <div>
                <h2>{t('reviewHeading')}</h2>
                <p>
                  {active ? `${t('reviewingPrefix')} ${active.file.name}` : t('reviewSubEmpty')}
                </p>
              </div>
              <span className={`small-tag ${active?.status === 'saved' ? 'ok' : ''}`}>
                {active?.status === 'saved'
                  ? t('statusSaved')
                  : active?.scan?.bank
                    ? active.scan.bank
                    : active?.status === 'scanning'
                      ? t('statusScanning')
                      : t('awaitingSlip')}
              </span>
            </div>

            {!active ? (
              <div className="review-placeholder">
                <ScanLine size={36} strokeWidth={1.5} />
                <h3>{t('reviewEmptyTitle')}</h3>
                <p>{t('reviewEmptySub')}</p>
                <div className="skeleton-field" />
                <div className="skeleton-field short" />
                <div className="skeleton-field" />
              </div>
            ) : active.status === 'pending' || active.status === 'scanning' ? (
              <div className="scanning-state">
                <Busy text={t('scanningSlip')} />
                <p>{t('scanningSlipSub')}</p>
              </div>
            ) : active.status === 'error' ? (
              <div className="review-error-state">
                <ErrorBox error={active.error || t('couldNotReadSlip')} />
                <div className="review-error-actions">
                  <button type="button" className="button primary" onClick={() => retryItem(active.id)}>
                    <RotateCcw size={15} strokeWidth={1.75} />
                    {t('retryScan')}
                  </button>
                  <button type="button" className="button secondary" onClick={() => removeItem(active.id)}>
                    {t('removeFromQueue')}
                  </button>
                </div>
              </div>
            ) : active.status === 'saved' ? (
              <div className="review-placeholder">
                <span className="saved-check">
                  <Check size={24} strokeWidth={1.75} />
                </span>
                <h3>{t('slipSavedTitle')}</h3>
                <p>{t('slipSavedSub')}</p>
              </div>
            ) : active.scan ? (
              <>
                <ErrorBox error={active.error} />
                <div className="notice">
                  <Check size={15} strokeWidth={1.75} />
                  <span>
                    {active.scan.suggested_category_name
                      ? `${t('autoCategorized')}: ${catName(active.scan.suggested_category_name)} · ${active.scan.warning}`
                      : active.scan.warning}
                  </span>
                </div>
                <EntryForm
                  key={active.id}
                  categories={categories}
                  initial={{
                    merchant: active.scan.recipient || active.scan.merchant,
                    date: active.scan.date || '',
                    amount: active.scan.amount ?? '',
                    receipt_id: active.scan.receipt_id,
                    line_items: active.scan.line_items,
                    reference_code: active.scan.reference_code,
                    source: 'bank_transfer',
                    kind: 'expense',
                    category_id: active.scan.suggested_category_id || defaultCategoryId,
                  }}
                  onSave={(data) => saveSingle(active.id, data)}
                />
                <details className="raw-text">
                  <summary>{t('viewRawOcr')}</summary>
                  <pre>{active.scan.raw_text || t('noTextDetected')}</pre>
                </details>
              </>
            ) : null}
          </section>
        </div>
      )}
    </>
  )
}
