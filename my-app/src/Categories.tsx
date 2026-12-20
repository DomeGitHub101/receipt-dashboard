import { useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import type { Category } from './types'
import { api } from './api'
import { ErrorBox, Modal, Pal } from './components'
import { message } from './utils'
import { useI18n } from './i18n'

export default function Categories({
  categories,
  onChange,
  notify,
}: {
  categories: Category[]
  onChange: () => Promise<void>
  notify: (text: string) => void
}) {
  const { t, lang, catName } = useI18n()
  const [editing, setEditing] = useState<Partial<Category> | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(e.currentTarget)
    try {
      await api(editing?.id ? `/categories/${editing.id}` : '/categories', {
        method: editing?.id ? 'PUT' : 'POST',
        body: JSON.stringify({ name: form.get('name'), color: form.get('color') }),
      })
      await onChange()
      setEditing(null)
      notify(t('categorySaved'))
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (!deleting) return
    setBusy(true)
    setError('')
    try {
      await api(`/categories/${deleting.id}`, { method: 'DELETE' })
      await onChange()
      setDeleting(null)
      notify(t('categoryDeleted'))
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="category-intro">
        <div>
          <h2>{t('spendingCategories')}</h2>
          <p>{t('spendingCategoriesSub')}</p>
        </div>
        <button
          className="button secondary"
          onClick={() => {
            setError('')
            setEditing({})
          }}
        >
          <Plus size={17} />
          {t('newCategory')}
        </button>
      </div>
      <div className="category-grid">
        {categories.map((c) => {
          const label = catName(c.name)
          return (
            <article key={c.id} className="category-manage">
              <div className="category-manage-head">
                <Pal name={label} color={c.color} size={28} />
                <div className="category-manage-info">
                  <h3>{label}</h3>
                  <span className="category-hex">{c.color.toUpperCase()}</span>
                </div>
              </div>
              <div className="category-manage-actions">
                <button
                  className="icon-button"
                  aria-label={`${t('editCategory')} ${label}`}
                  onClick={() => {
                    setError('')
                    setEditing(c)
                  }}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="icon-button danger-text"
                  aria-label={`${t('deleteCategoryBtn')} ${label}`}
                  onClick={() => {
                    setError('')
                    setDeleting(c)
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </article>
          )
        })}
      </div>
      {editing && (
        <Modal
          title={editing.id ? t('editCategory') : t('newCategory')}
          onClose={() => {
            if (!busy) setEditing(null)
          }}
        >
          <form onSubmit={save} className="entry-form">
            <ErrorBox error={error} />
            <label>
              {t('categoryName')}
              <input
                name="name"
                required
                maxLength={60}
                defaultValue={editing.name || ''}
                placeholder={t('categoryPlaceholder')}
              />
            </label>
            <label>
              {t('colorMarker')}
              <input
                className="color-input"
                type="color"
                name="color"
                defaultValue={editing.color || '#787774'}
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? t('saving') : t('saveCategory')}
            </button>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal
          title={t('deleteCategoryTitle')}
          onClose={() => {
            if (!busy) setDeleting(null)
          }}
        >
          <p className="modal-description">
            {lang === 'th'
              ? `“${catName(deleting.name)}” จะถูกลบออก หมวดหมู่ที่ยังมีรายการใช้งานอยู่จะต้องย้ายรายการออกก่อน`
              : `“${deleting.name}” will be removed. Categories with existing transactions must be emptied first.`}
          </p>
          <ErrorBox error={error} />
          <div className="form-actions">
            <button className="button secondary" disabled={busy} onClick={() => setDeleting(null)}>
              {t('keepIt')}
            </button>
            <button className="button danger" disabled={busy} onClick={remove}>
              {busy ? t('deleting') : t('deleteCategoryBtn')}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
