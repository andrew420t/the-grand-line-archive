import { useState } from 'react'
import { Check, Eye, EyeOff, X } from 'lucide-react'

/**
 * Shared, explicit confirmation before making inventory visible in the public
 * Archive. The parent owns the saved value; this control only requests a change.
 */
export default function ArchivePublicationControl({
  checked = false,
  onChange,
  disabled = false,
  label = 'Post this card to the public Archive',
  description = 'When posted, customers can see this card in the Archive and buy it while stock is available.',
  confirmTitle,
  confirmDescription,
  confirmLabel,
}) {
  const [pendingValue, setPendingValue] = useState(null)
  const isPublishing = pendingValue === true

  const requestChange = (nextValue) => {
    if (disabled || nextValue === Boolean(checked)) return
    setPendingValue(nextValue)
  }

  const confirmChange = () => {
    if (pendingValue === null) return
    onChange?.(pendingValue)
    setPendingValue(null)
  }

  return (
    <>
      <div className={checked ? 'archive-publication-control is-published' : 'archive-publication-control'}>
        <label className="check-field archive-publication-control__toggle">
          <input
            type="checkbox"
            checked={Boolean(checked)}
            disabled={disabled}
            onChange={(event) => requestChange(event.target.checked)}
          />
          <span>
            <strong>{label}</strong>
            <small>{description}</small>
            <em>{checked ? 'Currently posted to the public Archive' : 'Currently private · inventory only'}</em>
          </span>
        </label>
      </div>

      {pendingValue !== null && (
        <div className="modal-backdrop archive-publication-confirm-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setPendingValue(null)
        }}>
          <section className="archive-publication-confirm" role="alertdialog" aria-modal="true" aria-labelledby="archive-publication-confirm-title" aria-describedby="archive-publication-confirm-description">
            <div className="archive-publication-confirm__heading">
              <span className="archive-publication-confirm__icon">{isPublishing ? <Eye size={19} /> : <EyeOff size={19} />}</span>
              <button className="icon-button" type="button" aria-label="Close confirmation" onClick={() => setPendingValue(null)}><X size={18} /></button>
            </div>
            <p className="eyebrow">ARCHIVE PUBLICATION</p>
            <h2 id="archive-publication-confirm-title">{confirmTitle || (isPublishing ? 'Post to the public Archive?' : 'Remove from the public Archive?')}</h2>
            <p id="archive-publication-confirm-description">{confirmDescription || (isPublishing
              ? description
              : 'This card will be hidden from customers and kept safely in your private Inventory Book. You can post it again later.')}</p>
            <div className="archive-publication-confirm__actions">
              <button className="button button--outline" type="button" onClick={() => setPendingValue(null)}>Cancel</button>
              <button className="button button--gold" type="button" onClick={confirmChange}>
                {isPublishing ? <Check size={15} /> : <EyeOff size={15} />}
                {confirmLabel || (isPublishing ? 'Yes, post to Archive' : 'Yes, make private')}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
