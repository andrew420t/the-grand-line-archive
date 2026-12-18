const GRID_WIDTH = 24
const GRID_HEIGHT = 34
const descriptorCache = new Map()
const MAX_CACHED_DESCRIPTORS = 400

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

/**
 * Build a compact, illumination-tolerant descriptor from card artwork.
 * This is an assistive visual similarity signal, not a trained classifier and
 * never sufficient to confirm a printing on its own.
 */
export function buildCardVisualDescriptor(imageData) {
  const width = Number(imageData?.width)
  const height = Number(imageData?.height)
  const pixels = imageData?.data
  if (!width || !height || !pixels || pixels.length < width * height * 4) return null

  const grayscale = []
  const hueHistogram = new Array(12).fill(0)
  const saturationHistogram = new Array(6).fill(0)
  let saturatedPixels = 0

  for (let y = 0; y < GRID_HEIGHT; y += 1) {
    const sourceY = Math.min(height - 1, Math.floor((y + 0.5) * height / GRID_HEIGHT))
    for (let x = 0; x < GRID_WIDTH; x += 1) {
      const sourceX = Math.min(width - 1, Math.floor((x + 0.5) * width / GRID_WIDTH))
      const offset = (sourceY * width + sourceX) * 4
      const red = pixels[offset] / 255
      const green = pixels[offset + 1] / 255
      const blue = pixels[offset + 2] / 255
      const luminance = red * 0.299 + green * 0.587 + blue * 0.114
      grayscale.push(luminance)

      const maximum = Math.max(red, green, blue)
      const minimum = Math.min(red, green, blue)
      const delta = maximum - minimum
      const saturation = maximum <= 0 ? 0 : delta / maximum
      let hue = 0
      if (delta > 0) {
        if (maximum === red) hue = ((green - blue) / delta) % 6
        else if (maximum === green) hue = (blue - red) / delta + 2
        else hue = (red - green) / delta + 4
        hue = ((hue * 60) + 360) % 360
      }
      if (saturation > 0.12 && maximum > 0.12) {
        hueHistogram[Math.min(11, Math.floor(hue / 30))] += 1
        saturatedPixels += 1
      }
      saturationHistogram[Math.min(5, Math.floor(saturation * 6))] += 1
    }
  }

  const mean = grayscale.reduce((sum, value) => sum + value, 0) / grayscale.length
  const variance = grayscale.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / grayscale.length
  const deviation = Math.sqrt(variance)
  const normalizedGray = deviation < 0.012
    ? grayscale.map(() => 0)
    : grayscale.map((value) => (value - mean) / deviation)

  const hueTotal = hueHistogram.reduce((sum, value) => sum + value, 0)
  const saturationTotal = saturationHistogram.reduce((sum, value) => sum + value, 0)
  return {
    grayscale: normalizedGray,
    hue: hueTotal ? hueHistogram.map((value) => value / hueTotal) : hueHistogram,
    saturation: saturationTotal ? saturationHistogram.map((value) => value / saturationTotal) : saturationHistogram,
    hasStructure: deviation >= 0.012,
    hasColour: saturatedPixels >= 6,
  }
}

function cosineSimilarity(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !left.length) return null
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index]
    leftNorm += left[index] ** 2
    rightNorm += right[index] ** 2
  }
  if (leftNorm < 1e-8 || rightNorm < 1e-8) return null
  return clamp(dot / Math.sqrt(leftNorm * rightNorm), -1, 1)
}

function histogramSimilarity(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !left.length) return null
  return left.reduce((sum, value, index) => sum + Math.min(value, right[index]), 0)
}

/** Returns a heuristic 0–100 similarity score, not a match probability. */
export function scoreCardVisualDescriptors(left, right) {
  if (!left || !right) return null
  if ((!left.hasStructure && !left.hasColour) || (!right.hasStructure && !right.hasColour)) return null
  const structural = left.hasStructure && right.hasStructure
    ? cosineSimilarity(left.grayscale, right.grayscale)
    : null
  const hue = left.hasColour && right.hasColour ? histogramSimilarity(left.hue, right.hue) : null
  const saturation = histogramSimilarity(left.saturation, right.saturation)
  const available = []
  if (structural !== null) available.push({ score: (structural + 1) / 2, weight: 0.62 })
  if (hue !== null) available.push({ score: hue, weight: 0.28 })
  if (saturation !== null) available.push({ score: saturation, weight: 0.10 })
  const weight = available.reduce((sum, item) => sum + item.weight, 0)
  if (!weight) return null
  return Math.round(100 * available.reduce((sum, item) => sum + item.score * item.weight, 0) / weight)
}

function drawCover(context, source, width, height) {
  const sourceWidth = Number(source?.width || source?.videoWidth || source?.naturalWidth)
  const sourceHeight = Number(source?.height || source?.videoHeight || source?.naturalHeight)
  if (!sourceWidth || !sourceHeight) throw new Error('The card image has no readable dimensions.')
  const scale = Math.max(width / sourceWidth, height / sourceHeight)
  const cropWidth = width / scale
  const cropHeight = height / scale
  const sx = (sourceWidth - cropWidth) / 2
  const sy = (sourceHeight - cropHeight) / 2
  context.drawImage(source, sx, sy, cropWidth, cropHeight, 0, 0, width, height)
}

async function descriptorFromSource(source) {
  const canvas = document.createElement('canvas')
  canvas.width = GRID_WIDTH
  canvas.height = GRID_HEIGHT
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Visual comparison is unavailable in this browser.')
  drawCover(context, source, GRID_WIDTH, GRID_HEIGHT)
  return buildCardVisualDescriptor(context.getImageData(0, 0, GRID_WIDTH, GRID_HEIGHT))
}

function loadImage(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    let settled = false
    const finish = (callback, value) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      image.onload = null
      image.onerror = null
      callback(value)
    }
    const timeout = setTimeout(() => finish(reject, new Error('Catalogue image timed out.')), timeoutMs)
    image.crossOrigin = 'anonymous'
    image.onload = () => finish(resolve, image)
    image.onerror = () => finish(reject, new Error('Catalogue image is not readable for visual comparison.'))
    image.src = url
  })
}

async function descriptorForUrl(url, timeoutMs) {
  if (descriptorCache.has(url)) return descriptorCache.get(url)
  const image = await loadImage(url, timeoutMs)
  const descriptor = await descriptorFromSource(image)
  descriptorCache.set(url, descriptor)
  if (descriptorCache.size > MAX_CACHED_DESCRIPTORS) {
    descriptorCache.delete(descriptorCache.keys().next().value)
  }
  return descriptor
}

function getExactImageUrls(match) {
  return [...new Set([
    ...(Array.isArray(match?.imageUrls) ? match.imageUrls : []),
    match?.imageUrl,
    match?.fallbackImageUrl,
  ].filter((url) => typeof url === 'string' && url.trim()))].slice(0, 4)
}

async function descriptorForMatch(match, timeoutMs) {
  // Catalogue resolver orders exact-printing URLs first, followed by
  // same-language alternatives. Base-image fallbacks are excluded.
  for (const url of getExactImageUrls(match)) {
    try {
      return await descriptorForUrl(url, timeoutMs)
    } catch {
      // Try the next same-catalogue candidate; OCR remains available if all fail.
    }
  }
  return null
}

/**
 * Compare one cropped card photograph with a bounded set of exact catalogue
 * printing images. Cross-origin/CORP failures are skipped; OCR remains usable.
 */
export async function scoreCatalogueMatchesByVisualSimilarity(file, matches = [], options = {}) {
  if (!file || typeof document === 'undefined' || typeof Image === 'undefined') return {}
  const limit = Math.max(1, Math.min(24, Number(options.limit) || 12))
  const timeoutMs = Math.max(400, Math.min(5000, Number(options.timeoutMs) || 1800))
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
    const query = await descriptorFromSource(bitmap)
    const eligible = matches
      .filter((match) => match?.id && getExactImageUrls(match).length && !match.usesBaseImageFallback)
      .slice(0, limit)
    const pairs = await Promise.all(eligible.map(async (match) => {
      const reference = await descriptorForMatch(match, timeoutMs)
      const score = scoreCardVisualDescriptors(query, reference)
      return score === null ? null : [match.id, score]
    }))
    return Object.fromEntries(pairs.filter(Boolean))
  } catch {
    return {}
  } finally {
    bitmap?.close?.()
  }
}
