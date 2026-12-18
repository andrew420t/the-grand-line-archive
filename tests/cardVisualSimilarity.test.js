import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCardVisualDescriptor, scoreCardVisualDescriptors } from '../src/admin/cardVisualSimilarity.js'

function imageData(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [red, green, blue] = paint(x, y)
      const offset = (y * width + x) * 4
      data[offset] = red
      data[offset + 1] = green
      data[offset + 2] = blue
      data[offset + 3] = 255
    }
  }
  return { width, height, data }
}

test('identical card artwork descriptors score as a perfect match', () => {
  const art = imageData(48, 68, (x, y) => (
    x < 20 ? [215, 65 + y, 25] : y < 28 ? [25, 90, 180] : [230, 195, 90]
  ))
  const first = buildCardVisualDescriptor(art)
  const second = buildCardVisualDescriptor(art)
  assert.equal(scoreCardVisualDescriptors(first, second), 100)
})

test('different colour and structure produces a lower similarity score', () => {
  const first = buildCardVisualDescriptor(imageData(48, 68, (x, y) => (
    (x + y) % 2 ? [220, 35, 30] : [25, 80, 190]
  )))
  const second = buildCardVisualDescriptor(imageData(48, 68, (x, y) => (
    x < 24 ? [15, 185, 75] : [235, 215, 35]
  )))
  assert.ok(scoreCardVisualDescriptors(first, second) < 80)
})

test('invalid image data is rejected safely', () => {
  assert.equal(buildCardVisualDescriptor(null), null)
  assert.equal(scoreCardVisualDescriptors(null, null), null)
})

test('a featureless image does not claim a strong structured match', () => {
  const white = buildCardVisualDescriptor(imageData(48, 68, () => [255, 255, 255]))
  assert.equal(white.hasStructure, false)
  assert.equal(scoreCardVisualDescriptors(white, white), null)
})
