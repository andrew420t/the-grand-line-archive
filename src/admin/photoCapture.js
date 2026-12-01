export function cropRectFromDrag(start, point) {
  if (!start || !point) return null
  const values = [start.x, start.y, point.x, point.y].map(Number)
  if (!values.every(Number.isFinite)) return null
  const [startX, startY, pointX, pointY] = values
  const round = (value) => Math.round(value * 1e6) / 1e6
  return {
    x: round(Math.min(startX, pointX)),
    y: round(Math.min(startY, pointY)),
    width: round(Math.abs(pointX - startX)),
    height: round(Math.abs(pointY - startY)),
  }
}

export function validateNormalizedPhotoCrop(crop, imageWidth, imageHeight, minimumPixels = 32) {
  if (!crop || !Number.isFinite(imageWidth) || !Number.isFinite(imageHeight)) return null
  const values = [crop.x, crop.y, crop.width, crop.height].map(Number)
  if (!values.every(Number.isFinite) || imageWidth < 1 || imageHeight < 1) return null
  const [x, y, width, height] = values
  if (x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 100 || y + height > 100) return null
  const rect = {
    x: Math.round(imageWidth * x / 100),
    y: Math.round(imageHeight * y / 100),
    width: Math.round(imageWidth * width / 100),
    height: Math.round(imageHeight * height / 100),
  }
  if (rect.width < minimumPixels || rect.height < minimumPixels) return null
  if (rect.x + rect.width > imageWidth || rect.y + rect.height > imageHeight) return null
  return rect
}

export function calculateCameraFrameCrop({
  sourceWidth,
  sourceHeight,
  previewWidth,
  previewHeight,
  frameLeft,
  frameTop,
  frameWidth,
  frameHeight,
  zoom = 1,
  hardwareZoom = false,
  videoLeft = null,
  videoTop = null,
  videoWidth = null,
  videoHeight = null,
}) {
  const hasRenderedVideoBox = [videoLeft, videoTop, videoWidth, videoHeight].every((value) => value !== null && value !== undefined && Number.isFinite(Number(value)))
  const values = [sourceWidth, sourceHeight, previewWidth, previewHeight, frameLeft, frameTop, frameWidth, frameHeight, zoom].map(Number)
  if (hasRenderedVideoBox) values.push(Number(videoLeft), Number(videoTop), Number(videoWidth), Number(videoHeight))
  if (!values.every(Number.isFinite)) return null
  if (sourceWidth <= 0 || sourceHeight <= 0 || previewWidth <= 0 || previewHeight <= 0 || frameWidth <= 0 || frameHeight <= 0 || zoom < 1) return null
  const boxLeft = hasRenderedVideoBox ? Number(videoLeft) : 0
  const boxTop = hasRenderedVideoBox ? Number(videoTop) : 0
  const boxWidth = hasRenderedVideoBox ? Number(videoWidth) : previewWidth
  const boxHeight = hasRenderedVideoBox ? Number(videoHeight) : previewHeight
  if (boxWidth <= 0 || boxHeight <= 0) return null
  // When supplied, the video box is measured after CSS zoom transforms. Its
  // DOM rectangle therefore describes the exact rendered image container;
  // object-fit: contain letterboxing is calculated inside that rectangle.
  const fit = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight)
  const width = sourceWidth * fit
  const height = sourceHeight * fit
  const scale = hasRenderedVideoBox || hardwareZoom ? 1 : zoom
  const left = boxLeft + (boxWidth - width) / 2 + (hasRenderedVideoBox ? 0 : ((previewWidth - width) / 2 - previewWidth / 2) * (scale - 1))
  const top = boxTop + (boxHeight - height) / 2 + (hasRenderedVideoBox ? 0 : ((previewHeight - height) / 2 - previewHeight / 2) * (scale - 1))
  const displayedWidth = width * scale
  const displayedHeight = height * scale
  const x = (frameLeft - left) / displayedWidth
  const y = (frameTop - top) / displayedHeight
  const cropWidth = frameWidth / displayedWidth
  const cropHeight = frameHeight / displayedHeight
  const tolerance = 0.02
  if (x < -tolerance || y < -tolerance || x + cropWidth > 1 + tolerance || y + cropHeight > 1 + tolerance) return null
  const leftRatio = Math.max(0, x)
  const topRatio = Math.max(0, y)
  const rightRatio = Math.min(1, x + cropWidth)
  const bottomRatio = Math.min(1, y + cropHeight)
  const rect = {
    x: Math.round(leftRatio * sourceWidth),
    y: Math.round(topRatio * sourceHeight),
    width: Math.round((rightRatio - leftRatio) * sourceWidth),
    height: Math.round((bottomRatio - topRatio) * sourceHeight),
  }
  return rect.width >= 32 && rect.height >= 32 ? rect : null
}

/** Map a viewfinder crop from the live video frame to a still-photo bitmap. */
export function mapCameraCropToCaptureSource(crop, videoWidth, videoHeight, sourceWidth, sourceHeight) {
  const values = [crop?.x, crop?.y, crop?.width, crop?.height, videoWidth, videoHeight, sourceWidth, sourceHeight].map(Number)
  if (!values.every(Number.isFinite)) return null
  const [x, y, width, height, vw, vh, sw, sh] = values
  if (vw <= 0 || vh <= 0 || sw <= 0 || sh <= 0 || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > vw || y + height > vh) return null
  const left = Math.max(0, Math.min(sw - 1, Math.round(x / vw * sw)))
  const top = Math.max(0, Math.min(sh - 1, Math.round(y / vh * sh)))
  const right = Math.max(left + 1, Math.min(sw, Math.round((x + width) / vw * sw)))
  const bottom = Math.max(top + 1, Math.min(sh, Math.round((y + height) / vh * sh)))
  return { x: left, y: top, width: right - left, height: bottom - top }
}
