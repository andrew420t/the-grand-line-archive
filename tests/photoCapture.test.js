import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateCameraFrameCrop,
  mapCameraCropToCaptureSource,
  prefersNativeStillCameraCapture,
  cropRectFromDrag,
  validateNormalizedPhotoCrop,
} from '../src/admin/photoCapture.js'

test('manual crop selection supports dragging in either direction', () => {
  assert.deepEqual(cropRectFromDrag({ x: 0.8, y: 0.7 }, { x: 0.2, y: 0.1 }), {
    x: 0.2, y: 0.1, width: 0.6, height: 0.6,
  })
})

test('manual crop maps percentage selection to original image pixels', () => {
  assert.deepEqual(validateNormalizedPhotoCrop({ x: 10, y: 20, width: 40, height: 30 }, 1000, 2000), {
    x: 100, y: 400, width: 400, height: 600,
  })
})

test('manual crop rejects selections that are too small or outside the photograph', () => {
  assert.equal(validateNormalizedPhotoCrop({ x: 0, y: 0, width: 1, height: 1 }, 1000, 1000), null)
  assert.equal(validateNormalizedPhotoCrop({ x: 90, y: 20, width: 20, height: 30 }, 1000, 1000), null)
  assert.equal(validateNormalizedPhotoCrop({ x: -1, y: 0, width: 50, height: 50 }, 1000, 1000), null)
})

test('camera number guide maps the visible rectangle to source pixels', () => {
  assert.deepEqual(calculateCameraFrameCrop({
    sourceWidth: 1600,
    sourceHeight: 1200,
    previewWidth: 400,
    previewHeight: 300,
    frameLeft: 40,
    frameTop: 120,
    frameWidth: 320,
    frameHeight: 60,
    zoom: 1,
    hardwareZoom: false,
  }), { x: 160, y: 480, width: 1280, height: 240 })
})

test('digital camera zoom maps the guide to a tighter source crop', () => {
  assert.deepEqual(calculateCameraFrameCrop({
    sourceWidth: 1600,
    sourceHeight: 1200,
    previewWidth: 400,
    previewHeight: 300,
    frameLeft: 40,
    frameTop: 120,
    frameWidth: 320,
    frameHeight: 60,
    zoom: 2,
    hardwareZoom: false,
  }), { x: 480, y: 540, width: 640, height: 120 })
})

test('hardware camera zoom is not applied twice when mapping the guide', () => {
  assert.deepEqual(calculateCameraFrameCrop({
    sourceWidth: 1600,
    sourceHeight: 1200,
    previewWidth: 400,
    previewHeight: 300,
    frameLeft: 40,
    frameTop: 120,
    frameWidth: 320,
    frameHeight: 60,
    zoom: 2,
    hardwareZoom: true,
  }), { x: 160, y: 480, width: 1280, height: 240 })
})

test('camera guide rejects a frame in the letterboxed area outside the video image', () => {
  assert.equal(calculateCameraFrameCrop({
    sourceWidth: 1600,
    sourceHeight: 900,
    previewWidth: 400,
    previewHeight: 300,
    frameLeft: 0,
    frameTop: 0,
    frameWidth: 400,
    frameHeight: 20,
    zoom: 1,
    hardwareZoom: false,
  }), null)
})

test('camera guide maps against the actual rendered video box inside a wider panel', () => {
  assert.deepEqual(calculateCameraFrameCrop({
    sourceWidth: 1920,
    sourceHeight: 1080,
    previewWidth: 360,
    previewHeight: 270,
    videoLeft: 0,
    videoTop: 0,
    videoWidth: 360,
    videoHeight: 270,
    frameLeft: 25,
    frameTop: 105,
    frameWidth: 310,
    frameHeight: 60,
    zoom: 7.8,
    hardwareZoom: true,
  }), { x: 133, y: 380, width: 1653, height: 320 })
})

test('camera guide maps a CSS-zoomed video using its transformed DOM rectangle', () => {
  assert.deepEqual(calculateCameraFrameCrop({
    sourceWidth: 1920,
    sourceHeight: 1080,
    previewWidth: 360,
    previewHeight: 270,
    videoLeft: -1260,
    videoTop: -945,
    videoWidth: 2880,
    videoHeight: 2160,
    frameLeft: 25,
    frameTop: 105,
    frameWidth: 310,
    frameHeight: 60,
    zoom: 1,
    hardwareZoom: false,
  }), { x: 857, y: 520, width: 207, height: 40 })
})

test('maps a 16:9 live viewfinder into the centred 16:9 area of a 4:3 native still image', () => {
  assert.deepEqual(mapCameraCropToCaptureSource(
    { x: 320, y: 180, width: 1280, height: 180 },
    1600,
    900,
    4032,
    3024,
  ), { x: 806, y: 832, width: 3226, height: 453 })
})

test('rejects a live viewfinder crop outside the video source when mapping to a still', () => {
  assert.equal(mapCameraCropToCaptureSource(
    { x: 1500, y: 0, width: 200, height: 100 },
    1600,
    1200,
    4032,
    3024,
  ), null)
})


test('prefers native still-photo capture on iPhone, iPad and touch iPadOS', () => {
  assert.equal(prefersNativeStillCameraCapture({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), true)
  assert.equal(prefersNativeStillCameraCapture({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)' }), true)
  assert.equal(prefersNativeStillCameraCapture({ platform: 'MacIntel', maxTouchPoints: 5 }), true)
})

test('keeps the live camera path on desktop devices', () => {
  assert.equal(prefersNativeStillCameraCapture({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', maxTouchPoints: 1 }), false)
  assert.equal(prefersNativeStillCameraCapture({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 0 }), false)
})


test('cover-fit live camera crop accounts for the video image being clipped to the preview', () => {
  const crop = calculateCameraFrameCrop({
    sourceWidth: 1920,
    sourceHeight: 1080,
    previewWidth: 300,
    previewHeight: 420,
    videoLeft: 0,
    videoTop: 0,
    videoWidth: 300,
    videoHeight: 420,
    frameLeft: 25,
    frameTop: 35,
    frameWidth: 250,
    frameHeight: 350,
    hardwareZoom: true,
    objectFit: 'cover',
  })
  assert.ok(crop)
  assert.ok(crop.x > 0)
  assert.ok(crop.width < 1920)
  assert.ok(crop.height < 1080)
})
