import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import CatalogueReferenceImage from './CatalogueReferenceImage'
import { collectrSearchUrl } from './cardCatalogue'

export default function CatalogueMatchCard({ match, onUseDetails, useLabel = 'Use details', disabled = false, compact = false }) {
  const [expandedImage, setExpandedImage] = useState(null)
  const imageTriggerRef = useRef(null)

  useEffect(() => {
    if (!expandedImage) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setExpandedImage(null)
        requestAnimationFrame(() => imageTriggerRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expandedImage])

  const openImage = (event) => {
    const image = event.currentTarget.querySelector('img')
    if (!image?.src) return
    imageTriggerRef.current = event.currentTarget
    setExpandedImage({ src: image.src, alt: image.alt })
  }

  const closeImage = () => {
    setExpandedImage(null)
    requestAnimationFrame(() => imageTriggerRef.current?.focus())
  }

  return (
    <article className={compact ? 'catalogue-match-card catalogue-match-card--compact' : 'catalogue-match-card'} key={match.id}>
      <button className="catalogue-match-card__image-trigger" type="button" onClick={openImage} aria-label={`Enlarge ${match.name || match.cardNumber || 'card'} image`}>
        <CatalogueReferenceImage match={match} className="catalogue-match-card__image" />
        <span>Tap to enlarge</span>
      </button>
      <div className="catalogue-match-card__details">
        <strong>{match.officialImageOnly ? 'Official card image found' : match.name || 'Card name unavailable'}</strong>
        <span><b className="catalogue-language-label">{match.language || 'Language unknown'}</b> · {match.cardNumber || 'Card number unavailable'} · {match.setCode || 'Promo / set not listed'} · {match.rarity || 'Rarity not listed'} · {match.variant || 'Base'}</span>
        {match.officialImageOnly && <small>Image-only fallback: official base artwork is available, but card details and exact printing/finish are not in the local catalogue. Verify the card on Bandai before saving.</small>}
        <small>{match.colors || 'Colour not listed'} · {match.category || 'Card'} · {match.power ? match.power + ' power' : 'No power'} · {match.cost !== '' ? match.cost + ' cost' : 'No cost'}</small>
        {match.setName && <small>{match.setName}</small>}
        <div className="catalogue-match-card__actions">
          {match.officialCardlistUrl && <a className="button button--outline" href={match.officialCardlistUrl} target="_blank" rel="noopener noreferrer">Official Bandai list ↗</a>}
          <button className="button button--outline" type="button" onClick={() => window.open(collectrSearchUrl(match), '_blank', 'noopener,noreferrer')}>Open on Collectr ↗</button>
          {onUseDetails && <button className="button button--gold" type="button" disabled={disabled} onClick={onUseDetails}>{match.officialImageOnly ? 'Use image reference' : useLabel}</button>}
        </div>
      </div>
      {expandedImage && (
        <div
          className="catalogue-image-viewer"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeImage() }}
          onTouchStart={(event) => { if (event.target === event.currentTarget) event.currentTarget.dataset.backdropTouch = 'true' }}
          onTouchEnd={(event) => {
            if (event.target === event.currentTarget && event.currentTarget.dataset.backdropTouch === 'true') closeImage()
            delete event.currentTarget.dataset.backdropTouch
          }}
        >
          <section className="catalogue-image-viewer__dialog" role="dialog" aria-modal="true" aria-label={`Enlarged card image: ${expandedImage.alt}`}>
            <button className="catalogue-image-viewer__close" type="button" onClick={closeImage} aria-label="Close enlarged image">
              <X size={24} />
            </button>
            <img src={expandedImage.src} alt={expandedImage.alt} />
            <p>{match.language || 'Language unknown'} · {match.cardNumber || 'Card number unavailable'} · {match.variant || 'Base'}</p>
          </section>
        </div>
      )}
    </article>
  )
}
