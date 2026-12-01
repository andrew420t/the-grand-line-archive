/**
 * Move through source URLs first, then try the administrator's saved image.
 * A pending saved-image lookup must not be treated as a confirmed missing image.
 */
export function getCatalogueImageFailureNextState({ imageIndex = 0, candidateCount = 0, usingRemembered = false } = {}) {
  if (usingRemembered) return { useMemory: true, rememberedFailed: true }
  if (imageIndex + 1 < candidateCount) return { imageIndex: imageIndex + 1, useMemory: false, rememberedFailed: false }
  return { imageIndex, useMemory: true, rememberedFailed: false }
}
