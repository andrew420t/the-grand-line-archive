export function getCatalogueImageCandidates(match, storedImage = '') {
  const candidates = [
    storedImage,
    ...(Array.isArray(match?.imageUrls) ? match.imageUrls : []),
    match?.imageUrl,
    match?.fallbackImageUrl,
  ]
  return [...new Set(candidates.filter((url) => typeof url === 'string' && url.trim()).map((url) => url.trim()))]
}
