import { useEffect, useState } from 'react'
import { Anchor } from 'lucide-react'
import { findPrimaryCatalogueMatch } from './admin/cardCatalogue'
import { getCatalogueImageCandidates } from './admin/catalogueImageCandidates.js'

// Keep collection thumbnails on the same image-resolution path as the full card page.
export default function ArchiveCardImage({ product, className = '' }) {
  const [failed, setFailed] = useState(false)
  const [referenceImages, setReferenceImages] = useState([])
  const [referenceIndex, setReferenceIndex] = useState(0)
  const storedReferenceImage = product.raw?.catalogue_reference_image_url || product.raw?.reference_image_url || ''

  useEffect(() => {
    let active = true
    setFailed(false)
    setReferenceIndex(0)
    setReferenceImages(getCatalogueImageCandidates(null, storedReferenceImage))
    if (!product.raw?.card_number) {
      return () => { active = false }
    }
    findPrimaryCatalogueMatch(product.raw.card_number, product.raw.language, {
      printingKey: product.raw.catalogue_printing_key || product.raw.reference_printing_key || '',
      matchId: product.raw.catalogue_match_id || product.raw.reference_match_id || '',
      setCode: product.raw.set_code || product.setCode || '',
      variantLabel: product.raw.variant_label || '',
    })
      .then((match) => {
        if (active) {
          setReferenceImages(getCatalogueImageCandidates(match, storedReferenceImage))
          setReferenceIndex(0)
        }
      })
      .catch(() => {
        if (active) {
          setReferenceImages(getCatalogueImageCandidates(null, storedReferenceImage))
          setReferenceIndex(0)
        }
      })
    return () => { active = false }
  }, [product.id, product.image, product.raw?.card_number, product.raw?.language, product.raw?.catalogue_printing_key, product.raw?.reference_printing_key, product.raw?.catalogue_match_id, product.raw?.reference_match_id, product.raw?.catalogue_reference_image_url, product.raw?.reference_image_url, product.raw?.set_code, product.raw?.variant_label, product.setCode])

  const displayImage = product.image && !failed ? product.image : referenceImages[referenceIndex] || ''

  if (!displayImage) {
    return <span className={className}><Anchor size={27} strokeWidth={1.2} /></span>
  }

  return (
    <img
      className={className}
      src={displayImage}
      alt={product.name}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        if (displayImage === product.image && !failed) setFailed(true)
        else setReferenceIndex((current) => current + 1)
      }}
    />
  )
}
