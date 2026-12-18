import { useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, FlipHorizontal, ScanLine, X } from 'lucide-react'
import { calculateCameraFrameCrop } from './photoCapture'

function getGuideCrop(video, preview, guide, sourceWidth = video?.videoWidth, sourceHeight = video?.videoHeight) {
  if (!sourceWidth || !sourceHeight || !preview || !guide) return null
  const p = preview.getBoundingClientRect()
  const f = guide.getBoundingClientRect()
  const v = video.getBoundingClientRect()
  return calculateCameraFrameCrop({
    sourceWidth,
    sourceHeight,
    previewWidth: p.width,
    previewHeight: p.height,
    videoLeft: v.left - p.left,
    videoTop: v.top - p.top,
    videoWidth: v.width,
    videoHeight: v.height,
    frameLeft: f.left - p.left,
    frameTop: f.top - p.top,
    frameWidth: f.width,
    frameHeight: f.height,
    hardwareZoom: true,
    objectFit: 'cover',
  })
}

function measureFrame(canvas, context, video, preview, guide) {
  if (!video?.videoWidth || !video?.videoHeight) return null
  const crop = getGuideCrop(video, preview, guide)
  if (!crop) return null
  context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  let texture = 0
  let count = 0
  for (let y = 1; y < canvas.height; y += 1) {
    for (let x = 1; x < canvas.width; x += 1) {
      const index = (y * canvas.width + x) * 4
      const left = index - 4
      const above = index - canvas.width * 4
      const luminance = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114
      const leftLuminance = pixels[left] * 0.299 + pixels[left + 1] * 0.587 + pixels[left + 2] * 0.114
      const aboveLuminance = pixels[above] * 0.299 + pixels[above + 1] * 0.587 + pixels[above + 2] * 0.114
      texture += Math.abs(luminance - leftLuminance) + Math.abs(luminance - aboveLuminance)
      count += 2
    }
  }
  return { pixels, texture: count ? texture / count : 0 }
}

function averageMotion(current, previous) {
  if (!current || !previous || current.length !== previous.length) return Infinity
  let difference = 0
  for (let index = 0; index < current.length; index += 16) {
    difference += Math.abs(current[index] - previous[index])
    difference += Math.abs(current[index + 1] - previous[index + 1])
    difference += Math.abs(current[index + 2] - previous[index + 2])
  }
  const sampledPixels = Math.ceil(current.length / 16)
  return difference / Math.max(1, sampledPixels * 3)
}

export default function LiveCardCamera({ onCapture, disabled = false, active = true }) {
  const [cameraActive, setCameraActive] = useState(false)
  const [facingMode, setFacingMode] = useState('environment')
  const [autoCapture, setAutoCapture] = useState(false)
  const [steady, setSteady] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [captureMessage, setCaptureMessage] = useState('')
  const [cameraLabel, setCameraLabel] = useState('Rear camera')
  const [cameraZoom, setCameraZoom] = useState(1)
  const [zoomRange, setZoomRange] = useState({ min: 1, max: 3, step: 0.1 })
  const [hardwareZoomAvailable, setHardwareZoomAvailable] = useState(false)
  const videoRef = useRef(null)
  const stillPhotoInputRef = useRef(null)
  const previewRef = useRef(null)
  const guideRef = useRef(null)
  const streamRef = useRef(null)
  const captureRef = useRef(null)
  const autoCaptureRef = useRef(false)
  const busyRef = useRef(false)

  autoCaptureRef.current = autoCapture
  busyRef.current = disabled || capturing

  useEffect(() => {
    if (!cameraActive || !active) return undefined
    let mounted = true
    let stream

    const start = async () => {
      setCameraError('')
      setCaptureMessage('')
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera access is unavailable here. Use the Take photo or Upload option below.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        })
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        const track = stream.getVideoTracks()[0]
        const capabilities = track?.getCapabilities?.()
        const zoomCapability = capabilities?.zoom
        const settings = track?.getSettings?.() || {}
        if (zoomCapability && Number.isFinite(zoomCapability.min) && Number.isFinite(zoomCapability.max)) {
          setHardwareZoomAvailable(true)
          setZoomRange({ min: zoomCapability.min, max: zoomCapability.max, step: zoomCapability.step || 0.1 })
          setCameraZoom(settings.zoom || zoomCapability.min)
        } else {
          setHardwareZoomAvailable(false)
          setZoomRange({ min: 1, max: 3, step: 0.1 })
          setCameraZoom(1)
        }
        if (capabilities?.focusMode?.includes?.('continuous')) {
          try { await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }) } catch { /* Device autofocus remains available. */ }
        }
        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          await video.play()
        }
        if (!mounted) return
        setCameraLabel(settings.facingMode === 'user' ? 'Front camera' : 'Rear camera')
      } catch (error) {
        stream?.getTracks().forEach((track) => track.stop())
        if (!mounted) return
        const message = error?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser settings, or use Take photo below.'
          : error?.name === 'NotFoundError'
            ? 'No camera was found. Use Take photo or Upload below.'
            : `Could not start the live camera: ${error?.message || 'unknown camera error'}`
        setCameraError(message)
      }
    }

    start()
    return () => {
      mounted = false
      stream?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      if (videoRef.current) videoRef.current.srcObject = null
      setSteady(false)
    }
  }, [cameraActive, facingMode, active])

  useEffect(() => {
    if (!cameraActive || !active) return undefined
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 66
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return undefined
    let frameId = 0
    let lastSampleAt = 0
    let previousPixels = null
    let stableFrames = 0
    let lastAutoCaptureAt = 0

    const sample = (timestamp) => {
      if (timestamp - lastSampleAt >= 220 && videoRef.current?.readyState >= 2) {
        lastSampleAt = timestamp
        const current = measureFrame(canvas, context, videoRef.current, previewRef.current, guideRef.current)
        if (current) {
          const motion = averageMotion(current.pixels, previousPixels)
          const hasDetail = current.texture > 7
          if (motion < 5.5 && hasDetail) stableFrames += 1
          else stableFrames = 0
          const ready = stableFrames >= 4
          setSteady((value) => value === ready ? value : ready)
          if (autoCaptureRef.current && ready && !busyRef.current && timestamp - lastAutoCaptureAt > 3500) {
            lastAutoCaptureAt = timestamp
            stableFrames = 0
            // One auto-capture per opt-in. The user re-arms it after reviewing
            // this card, so a steady frame cannot overwrite a scan unexpectedly.
            autoCaptureRef.current = false
            setAutoCapture(false)
            captureRef.current?.()
          }
          previousPixels = current.pixels
        } else {
          stableFrames = 0
          previousPixels = null
          setSteady(false)
        }
      }
      frameId = requestAnimationFrame(sample)
    }
    frameId = requestAnimationFrame(sample)
    return () => cancelAnimationFrame(frameId)
  }, [cameraActive, active])

  const changeCameraZoom = async (value) => {
    const nextZoom = Number(value)
    setCameraZoom(nextZoom)
    if (!hardwareZoomAvailable) return
    const track = streamRef.current?.getVideoTracks?.()[0]
    if (!track) return
    try {
      await track.applyConstraints({ advanced: [{ zoom: nextZoom }] })
    } catch {
      setCameraError('This device could not apply camera zoom. Try moving the card closer or use the iPhone camera option.')
    }
  }

  const captureNativeStillPhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type?.startsWith('image/')) {
      setCameraError('The camera did not return a supported photograph. Please try again.')
      return
    }
    if (busyRef.current) return
    busyRef.current = true
    setCapturing(true)
    setCameraError('')
    try {
      // Preserve the original device photograph; do not downscale it to the
      // live preview dimensions or apply an unverified viewfinder crop.
      await onCapture?.(file)
      setCaptureMessage('Still photograph captured · ' + (file.type || 'image') + ' · ' + Math.round(file.size / 1024) + ' KB · original image sent for recognition')
      setSteady(false)
      closeCamera()
    } catch (error) {
      setCameraError(error?.message || 'The still photograph could not be added.')
    } finally {
      busyRef.current = disabled
      setCapturing(false)
    }
  }

  const captureCard = async () => {
    const video = videoRef.current
    if (busyRef.current || !video?.videoWidth || !video?.videoHeight) return
    busyRef.current = true
    setCapturing(true)
    setCameraError('')
    try {
      if (typeof video.requestVideoFrameCallback === 'function') {
        await new Promise((resolve) => {
          let done = false
          const finish = () => { if (!done) { done = true; resolve() } }
          video.requestVideoFrameCallback(finish)
          setTimeout(finish, 700)
        })
      }
      const crop = getGuideCrop(video, previewRef.current, guideRef.current)
      if (!crop) throw new Error('Keep the full card inside the gold guide and try again.')

      // Prefer a still exposure from the active rear-camera track. The live
      // preview remains in-page; this avoids using a low-resolution video frame
      // as the recognition source on browsers that support ImageCapture.
      let source = video
      let sourceWidth = video.videoWidth
      let sourceHeight = video.videoHeight
      let stillBitmap = null
      let captureMethod = 'live frame'
      const track = streamRef.current?.getVideoTracks?.()[0]
      if (typeof ImageCapture !== 'undefined' && track) {
        try {
          const stillBlob = await new ImageCapture(track).takePhoto()
          stillBitmap = await createImageBitmap(stillBlob)
          source = stillBitmap
          sourceWidth = stillBitmap.width
          sourceHeight = stillBitmap.height
          captureMethod = 'high-resolution still'
        } catch {
          // Some Safari/device combinations expose ImageCapture but reject
          // takePhoto; keep the scanner usable with the live-frame fallback.
        }
      }

      // Still photos can have a different aspect ratio and field of view
      // from the live video stream. Recalculate the guide crop against the
      // still's own dimensions instead of scaling video coordinates blindly.
      const sourceCrop = stillBitmap
        ? getGuideCrop(video, previewRef.current, guideRef.current, sourceWidth, sourceHeight)
        : crop
      if (!sourceCrop) {
        stillBitmap?.close?.()
        throw new Error('The camera still could not be aligned to the card guide. Please try again.')
      }
      const maxHeight = 3000
      const scale = Math.min(1, maxHeight / sourceCrop.height)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(sourceCrop.width * scale))
      canvas.height = Math.max(1, Math.round(sourceCrop.height * scale))
      const context = canvas.getContext('2d')
      if (!context) {
        stillBitmap?.close?.()
        throw new Error('Image capture is unavailable in this browser.')
      }
      context.drawImage(source, sourceCrop.x, sourceCrop.y, sourceCrop.width, sourceCrop.height, 0, 0, canvas.width, canvas.height)
      stillBitmap?.close?.()
      const blob = await new Promise((resolve, reject) => canvas.toBlob(
        (value) => value ? resolve(value) : reject(new Error('The card image could not be created.')),
        'image/jpeg',
        0.97,
      ))
      const file = new File([blob], `live-card-${Date.now()}.jpg`, { type: 'image/jpeg' })
      await onCapture?.(file)
      setCaptureMessage(`Captured card · ${captureMethod} · ${canvas.width} × ${canvas.height}px · OCR starting`)
      setSteady(false)
      closeCamera()
    } catch (error) {
      setCameraError(error?.message || 'The card could not be captured.')
    } finally {
      busyRef.current = disabled
      setCapturing(false)
    }
  }

  captureRef.current = captureCard

  const closeCamera = () => {
    setCameraActive(false)
    setAutoCapture(false)
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  return (
    <section className={cameraActive ? "live-card-camera live-card-camera--fullscreen" : "live-card-camera"} aria-labelledby="live-card-camera-title">
      <input
        ref={stillPhotoInputRef}
        className="live-card-camera__native-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={captureNativeStillPhoto}
        aria-label="Take a still photograph of the card"
      />
      <div className="live-card-camera__heading">
        <div>
          <p className="eyebrow"><ScanLine size={14} /> SMART SCANNER · LIVE CAMERA</p>
          <h3 id="live-card-camera-title">Frame the card. <em>Find its printing.</em></h3>
          <p>Capture a card inside the guide. The existing OCR and catalogue confirmation will then check the number, language and possible printings.</p>
        </div>
        {!cameraActive ? (
          <div className="live-card-camera__entry-actions">
            <button className="button button--gold" type="button" disabled={disabled || capturing} onClick={() => { setCameraError(''); setCameraActive(true) }}>
              <Camera size={16} /> Take still photo · zoom
            </button>
            <button className="button button--outline" type="button" disabled={disabled || capturing} onClick={() => { setCameraError(''); stillPhotoInputRef.current?.click() }}>
              Use iPhone camera
            </button>
            <button className="button button--outline" type="button" disabled={disabled || capturing} onClick={() => { setCameraError(''); setCameraActive(true) }}>
              <ScanLine size={16} /> Use live camera instead
            </button>
          </div>
        ) : (
          <button className="button button--quiet" type="button" onClick={closeCamera}><X size={15} /> Close camera</button>
        )}
      </div>

      {cameraActive && (
        <div className="live-card-camera__workspace">
          <div className="live-card-camera__preview" ref={previewRef}>
            <video ref={videoRef} autoPlay muted playsInline aria-label="Live card camera preview" style={{ transform: hardwareZoomAvailable ? undefined : `scale(${cameraZoom})` }} />
            <div className="live-card-camera__shade" />
            <div className={steady ? 'live-card-camera__guide is-steady' : 'live-card-camera__guide'} ref={guideRef}>
              <span>Place one card inside</span>
              <i />
              <i />
              <i />
              <i />
            </div>
            <div className="live-card-camera__camera-label">{cameraLabel}</div>
            <div className={steady ? 'live-card-camera__status is-ready' : 'live-card-camera__status'}>
              {steady ? <CheckCircle2 size={14} /> : <span className="live-card-camera__status-dot" />}
              {steady ? 'Image steady · check card framing' : 'Align card and hold still'}
            </div>
          </div>
          <div className="live-card-camera__controls">
            <label className="live-card-camera__zoom">
              <span><strong>Camera zoom</strong><output>{cameraZoom.toFixed(1)}×</output></span>
              <input type="range" min={zoomRange.min} max={zoomRange.max} step={zoomRange.step} value={cameraZoom} disabled={capturing || disabled} onChange={(event) => changeCameraZoom(event.target.value)} aria-label="Camera zoom" />
              <small>{hardwareZoomAvailable ? 'Using device camera zoom' : 'Using digital preview zoom'}</small>
            </label>
            <label className="live-card-camera__auto">
              <input type="checkbox" checked={autoCapture} disabled={disabled || capturing} onChange={(event) => setAutoCapture(event.target.checked)} />
              <span><strong>Auto capture when image is steady</strong><small>This checks image stability, not card identity. Keep the card fully inside the guide and review every result.</small></span>
            </label>
            <div className="live-card-camera__buttons">
              <button className="button button--outline" type="button" disabled={capturing || disabled} onClick={() => setFacingMode((current) => current === 'environment' ? 'user' : 'environment')}>
                <FlipHorizontal size={15} /> Flip
              </button>
              <button className="button button--gold live-card-camera__shutter" type="button" disabled={capturing || disabled} onClick={captureCard}>
                <Camera size={17} /> {capturing ? 'Capturing…' : 'Scan card'}
              </button>
            </div>
          </div>
        </div>
      )}

      {cameraError && <p className="form-error" role="alert">{cameraError}</p>}
      {captureMessage && <p className="live-card-camera__message" role="status">{captureMessage}</p>}
      <p className="live-card-camera__fallback">Still-photo capture uses the device camera flow and preserves the original photograph for recognition. Live preview is an optional fallback. Review the crop and every suggested match before saving.</p>
    </section>
  )
}
