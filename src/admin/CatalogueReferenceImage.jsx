import { useEffect, useState } from 'react'
import { getRememberedCardImageForPrinting } from './cardRecognitionMemory'

export function getCatalogueImageFailureNextState({ imageIndex = 0, candidateCount = 0, usingRemembered = false } = {}) {
  if (usingRemembered) return { useMemory: true, rememberedFailed: true }
  if (imageIndex + 1 < candidateCount) return { imageIndex: imageIndex + 1, useMemory: false, rememberedFailed: false }
  return { imageIndex, useMemory: true, rememberedFailed: false }
}

export default function CatalogueReferenceImage({ match, className = '' }) {
  const candidates = [...new Set([
    ...(Array.isArray(match?.imageUrls) ? match.imageUrls : []),
    match?.imageUrl,
    match?.fallbackImageUrl,
  ].filter(Boolean))]
  const [imageIndex, setImageIndex] = useState(0)
  const [useMemory, setUseMemory] = useState(false)
  const [rememberedFailed, setRememberedFailed] = useState(false)
  const [rememberedUrl, setRememberedUrl] = useState('')
  const [memoryChecked, setMemoryChecked] = useState(false)

  useEffect(() => {
    let cancelled = false
    let objectUrl = ''
    setRememberedUrl('')
    setMemoryChecked(false)
    setImageIndex(0)
    setRememberedFailed(false)
    setUseMemory(candidates.length === 0)

    if (!match?.id) {
      setMemoryChecked(true)
      return undefined
    }
    getRememberedCardImageForPrinting(match.id)
      .then((blob) => {
        if (cancelled) return
        if (blob) {
          objectUrl = URL.createObjectURL(blob)
          setRememberedUrl(objectUrl)
        }
        setMemoryChecked(true)
      })
      .catch(() => {
        if (!cancelled) setMemoryChecked(true)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [match?.id, match?.imageUrl, match?.fallbackImageUrl, JSON.stringify(match?.imageUrls || [])])

  const currentCandidate = useMemory ? rememberedUrl : candidates[imageIndex]
  if (currentCandidate && (!useMemory || !rememberedFailed)) {
    return (
      <img
        className={className}
        src={currentCandidate}
        alt={(match?.name || 'One Piece card') + ' · ' + (match?.language || 'reference') + (useMemory ? ' · saved reference photo' : ' reference image')}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        onError={() => {
          const next = getCatalogueImageFailureNextState({ imageIndex, candidateCount: candidates.length, usingRemembered: useMemory })
          if (next.rememberedFailed) setRememberedFailed(true)
          else if (next.useMemory) setUseMemory(true)
          else setImageIndex(next.imageIndex)
        }}
      />
    )
  }

  if (useMemory && !memoryChecked) {
    return <div className={'catalogue-reference-empty ' + className} role="img" aria-label={'Checking saved reference image for ' + (match?.cardNumber || 'this card')}><span>Checking saved card images…</span><small>{match?.language || 'Card reference'}</small></div>
  }

  return <div className={'catalogue-reference-empty ' + className} role="img" aria-label={'No reference image available for ' + (match?.cardNumber || 'this card')}><span>Image unavailable</span><small>{match?.language || 'Card reference'}</small></div>
}
