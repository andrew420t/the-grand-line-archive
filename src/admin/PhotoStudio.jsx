import { useEffect, useRef, useState } from 'react'
import { Camera, Crop, ImagePlus, RotateCw, ScanLine, Upload, X } from 'lucide-react'
import { calculateCameraFrameCrop, cropRectFromDrag, mapCameraCropToCaptureSource, prefersNativeStillCameraCapture, validateNormalizedPhotoCrop } from './photoCapture'

const photoRoles = [
  ['front', 'Card front'],
  ['back', 'Card back'],
  ['detail', 'Detail / other'],
]

const newPhotoId = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`

async function imageFromFile(file) {
  const url = URL.createObjectURL(file)
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('The photograph could not be opened for cropping.'))
      image.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function rotatePhotoFile(file, rotation) {
  if (!rotation) return file
  const image = await imageFromFile(file)
  const sideways = rotation === 90 || rotation === 270
  const canvas = document.createElement('canvas')
  canvas.width = sideways ? image.height : image.width
  canvas.height = sideways ? image.width : image.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Image editing is unavailable in this browser.')
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate(rotation * Math.PI / 180)
  context.drawImage(image, -image.width / 2, -image.height / 2)
  const blob = await new Promise((resolve, reject) => canvas.toBlob(
    (value) => value ? resolve(value) : reject(new Error('Could not rotate the photograph.')),
    'image/jpeg',
    0.96,
  ))
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '-rotated.jpg', { type: 'image/jpeg' })
}

function getNumberFrameCrop(video, preview, frame, zoom, hardwareZoom) {
  if (!video?.videoWidth || !video?.videoHeight || !preview || !frame) return null
  const p = preview.getBoundingClientRect()
  const f = frame.getBoundingClientRect()
  const v = video.getBoundingClientRect()
  return calculateCameraFrameCrop({
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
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
    zoom,
    hardwareZoom,
  })
}

export default function PhotoStudio({ photos, onPhotosChange, onNumberScannerRequested = () => {} }) {
  const [cameraActive, setCameraActive] = useState(false)
  const nativeCameraPreferred = prefersNativeStillCameraCapture(typeof navigator !== 'undefined' ? navigator : {})
  const [facingMode, setFacingMode] = useState('environment')
  const [selectedRole, setSelectedRole] = useState('front')
  const [cameraError, setCameraError] = useState('')
  const [notice, setNotice] = useState('')
  const [isCapturing, setIsCapturing] = useState(false)
  const [cameraMode, setCameraMode] = useState('photo')
  const [cameraZoom, setCameraZoom] = useState(1)
  const [cameraZoomRange, setCameraZoomRange] = useState({ min: 1, max: 4 })
  const [cameraZoomSupported, setCameraZoomSupported] = useState(false)
  const [cameraDiagnostics, setCameraDiagnostics] = useState(null)
  const [focusStatus, setFocusStatus] = useState('Waiting for camera')
  const [lastCaptureInfo, setLastCaptureInfo] = useState('')
  const [cropEditor, setCropEditor] = useState(null)
  const [cropSelection, setCropSelection] = useState({ x: 12, y: 12, width: 76, height: 76 })
  const [cropError, setCropError] = useState('')
  const videoRef = useRef(null)
  const previewRef = useRef(null)
  const numberFrameRef = useRef(null)
  const cameraTrackRef = useRef(null)
  const inputRef = useRef(null)
  const nativeCaptureInputRef = useRef(null)
  const nativeCaptureModeRef = useRef('photo')
  const cropPreviewRef = useRef(null)
  const cropDragRef = useRef(null)
  const captureLock = useRef(false)

  useEffect(() => {
    if (!cameraActive) return undefined

    let active = true
    let stream
    const videoElement = videoRef.current
    const startCamera = async () => {
      setCameraError('')
      setNotice('')
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not available in this browser or page context.')
        return
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 3840 },
            height: { ideal: 2160 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        })
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        cameraTrackRef.current = stream.getVideoTracks()[0] || null
        const capabilities = cameraTrackRef.current?.getCapabilities?.()
        // Apply focus only after the video is playing below. Some mobile
        // browsers silently ignore constraints issued before the camera is live.
        if (capabilities?.zoom && Number.isFinite(capabilities.zoom.max) && capabilities.zoom.max > capabilities.zoom.min) {
          setCameraZoomRange({ min: capabilities.zoom.min, max: capabilities.zoom.max })
          setCameraZoom(capabilities.zoom.min)
          setCameraZoomSupported(true)
        } else {
          setCameraZoomRange({ min: 1, max: 4 })
          setCameraZoom(1)
          setCameraZoomSupported(false)
        }
        if (videoElement) {
          videoElement.srcObject = stream
          await videoElement.play()
        }
        if (!active) return
        const track = cameraTrackRef.current
        let appliedFocus = 'Device autofocus (browser does not expose focus controls)'
        if (track && capabilities?.focusMode?.includes?.('continuous')) {
          try {
            await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] })
            appliedFocus = 'Continuous autofocus requested'
          } catch {
            appliedFocus = 'Device autofocus (continuous mode request unavailable)'
          }
        } else if (capabilities?.focusMode?.length) {
          appliedFocus = `Supported focus: ${capabilities.focusMode.join(', ')}`
        }
        setFocusStatus(appliedFocus)
        // Let the camera settle after its first focus request before capture.
        await new Promise((resolve) => setTimeout(resolve, 450))
        const settings = track?.getSettings?.() || {}
        setCameraDiagnostics({
          width: settings.width || videoElement?.videoWidth || 0,
          height: settings.height || videoElement?.videoHeight || 0,
          frameRate: settings.frameRate || 0,
          focusMode: settings.focusMode || appliedFocus,
          zoom: settings.zoom || null,
          facingMode: settings.facingMode || facingMode,
          deviceId: settings.deviceId ? 'available' : 'not exposed',
        })
      } catch (error) {
        stream?.getTracks().forEach((track) => track.stop())
        if (videoElement) videoElement.srcObject = null
        if (!active) return
        const message =
          error.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser settings and try again.'
            : error.name === 'NotFoundError'
              ? 'No camera was found. Upload a photograph instead.'
              : `Could not start the camera: ${error.message}`
        setCameraError(message)
      }
    }

    startCamera()
    return () => {
      active = false
      stream?.getTracks().forEach((track) => track.stop())
      if (videoElement) videoElement.srcObject = null
      cameraTrackRef.current = null
      setCameraDiagnostics(null)
      setFocusStatus('Camera closed')
    }
  }, [cameraActive, facingMode])

  useEffect(() => {
    if (!cameraActive || !cameraZoomSupported || !cameraTrackRef.current) return
    cameraTrackRef.current.applyConstraints({ advanced: [{ zoom: cameraZoom }] }).catch(() => {
      setCameraZoomSupported(false)
      setCameraZoomRange({ min: 1, max: 4 })
    })
  }, [cameraActive, cameraZoom, cameraZoomSupported])

  const addFiles = (fileList, options = {}) => {
    if (!fileList.length) return
    const imageFiles = [...fileList].filter((file) => file.type.startsWith('image/'))
    const rejectedCount = fileList.length - imageFiles.length
    const replacedCount = options.replaceRole ? photos.filter((photo) => photo.role === options.replaceRole).length : 0
    const remaining = Math.max(0, 12 - (photos.length - replacedCount))
    const accepted = imageFiles.slice(0, remaining)
    const overflowCount = imageFiles.length - accepted.length
    if (!accepted.length) {
      setNotice(rejectedCount ? 'Choose image files to add photographs.' : 'The photo limit is 12 per batch.')
      if (rejectedCount) setCameraError(rejectedCount + ' non-image file' + (rejectedCount === 1 ? ' was' : 's were') + ' skipped.')
      return
    }

    onPhotosChange((current) => {
      const replaced = options.replaceRole
        ? current.filter((photo) => photo.role !== options.replaceRole)
        : current
      if (options.replaceRole) {
        current.filter((photo) => photo.role === options.replaceRole).forEach((photo) => {
          if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
        })
      }
      return [
      ...replaced,
      ...accepted.map((file, index) => {
        const role = options.roleOverride && index === 0
          ? options.roleOverride
          : index === 0 && !replaced.some((photo) => photo.role === selectedRole)
            ? selectedRole
            : 'detail'
        return {
          id: newPhotoId(),
          file,
          previewUrl: URL.createObjectURL(file),
          name: file.name,
          role,
          rotation: 0,
          cropToCard: false,
          numberCrop: Boolean(options.numberCrop && index === 0),
          numberCropAspectRatio: options.numberCropAspectRatio && index === 0 ? options.numberCropAspectRatio : null,
        }
      }),
    ]
    })
    setNotice(accepted.length + ' photograph' + (accepted.length === 1 ? '' : 's') + ' ready for review.')
    const skippedMessages = []
    if (rejectedCount) skippedMessages.push(rejectedCount + ' non-image file' + (rejectedCount === 1 ? ' was' : 's were') + ' skipped.')
    if (overflowCount) skippedMessages.push(overflowCount + ' image' + (overflowCount === 1 ? '' : 's') + ' skipped because the batch limit is 12.')
    setCameraError(skippedMessages.join(' '))
  }

  const captureNativeCameraPhoto = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setCameraError('The camera did not return an image. Please take a photo or choose an image file.')
      return
    }

    // The iOS system camera UI handles autofocus and full-resolution still
    // capture. Its original image file enters the same photo review queue.
    const mode = nativeCaptureModeRef.current
    if (mode === 'number') {
      addFiles([file], { roleOverride: 'front', replaceRole: 'front' })
      setCameraActive(false)
      onNumberScannerRequested()
      setLastCaptureInfo(`${file.name} · ${Math.round(file.size / 1024)} KB · native iPhone still photo`)
      setNotice('iPhone photo received. Align the complete card number in the number-only viewfinder, then scan.')
    } else {
      addFiles([file], { roleOverride: selectedRole })
      setCameraActive(false)
      setLastCaptureInfo(`${file.name} · ${Math.round(file.size / 1024)} KB · native iPhone still photo`)
      setNotice(`${photoRoles.find(([role]) => role === selectedRole)?.[1] || 'Card'} photo received from the iPhone camera.`)
    }
  }

  const openNativeCamera = (mode = 'photo') => {
    setCameraError('')
    setNotice('')
    nativeCaptureModeRef.current = mode
    // Keep this click synchronous in the user's tap; iOS may block capture
    // pickers opened later from an async callback.
    nativeCaptureInputRef.current?.click()
  }

  const capturePhoto = async () => {
    const video = videoRef.current
    if (captureLock.current) return
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError('The camera preview is not ready yet.')
      return
    }
    captureLock.current = true
    setIsCapturing(true)
    setCameraError('')
    try {
      // Wait for a fresh decoded camera frame rather than capturing a stale
      // frame immediately after the user presses the shutter.
      if (typeof video.requestVideoFrameCallback === 'function') {
        await new Promise((resolve) => {
          let settled = false
          const finish = () => { if (!settled) { settled = true; resolve() } }
          video.requestVideoFrameCallback(finish)
          setTimeout(finish, 900)
        })
      } else {
        await new Promise((resolve) => setTimeout(resolve, 180))
      }
      const canvas = document.createElement('canvas')
      const numberCrop = cameraMode === 'number'
        ? getNumberFrameCrop(video, previewRef.current, numberFrameRef.current, cameraZoom, cameraZoomSupported)
        : null
      if (cameraMode === 'number' && !numberCrop) {
        throw new Error('Keep the complete card number inside the gold camera rectangle. If the frame is outside the camera image, reduce zoom.')
      }
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Image capture is unavailable in this browser.')
      let captureSource = video
      let stillBitmap = null
      let stillCaptureUsed = false
      // Where supported, ask the camera for a full-resolution still. iOS Safari
      // may not implement ImageCapture; it safely falls back to the live frame.
      const track = cameraTrackRef.current
      if (cameraMode === 'number' && track && typeof ImageCapture !== 'undefined') {
        try {
          const stillBlob = await new ImageCapture(track).takePhoto()
          stillBitmap = await createImageBitmap(stillBlob)
          captureSource = stillBitmap
          stillCaptureUsed = true
        } catch {
          captureSource = video
        }
      }
      const sourceWidth = captureSource === video ? video.videoWidth : captureSource.width
      const sourceHeight = captureSource === video ? video.videoHeight : captureSource.height
      const crop = numberCrop
        ? mapCameraCropToCaptureSource(numberCrop, video.videoWidth, video.videoHeight, sourceWidth, sourceHeight)
        : null
      if (numberCrop && !crop) throw new Error('The high-resolution camera image did not match the live viewfinder. Please retry the capture.')
      if (crop) {
        canvas.width = crop.width
        canvas.height = crop.height
        context.drawImage(captureSource, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
      } else {
        canvas.width = sourceWidth
        canvas.height = sourceHeight
        context.drawImage(captureSource, 0, 0, canvas.width, canvas.height)
      }
      stillBitmap?.close?.()
      setLastCaptureInfo(`${canvas.width} × ${canvas.height}px · ${stillCaptureUsed ? 'native still photo' : 'live video frame'}`)
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (captured) => captured
            ? resolve(captured)
            : reject(new Error('The camera image could not be captured.')),
          'image/jpeg',
          cameraMode === 'number' ? 0.98 : 0.94,
        )
      })
      const file = new File([blob], `card-${selectedRole}-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      })
      if (cameraMode === 'number') {
        addFiles([file], { roleOverride: 'front', replaceRole: 'front', numberCrop: true, numberCropAspectRatio: canvas.width / canvas.height })
        setCameraActive(false)
        onNumberScannerRequested()
        setNotice('Card-number photo captured. The number-only scanner is ready above.')
      } else {
        addFiles([file])
      }
    } catch (error) {
      setCameraError(error.message)
    } finally {
      captureLock.current = false
      setIsCapturing(false)
    }
  }

  const removePhoto = (photo) => {
    if (cropEditor?.photoId === photo.id) closeCropEditor()
    URL.revokeObjectURL(photo.previewUrl)
    onPhotosChange((current) => current.filter((entry) => entry.id !== photo.id))
  }

  const updatePhoto = (photoId, updates) => {
    onPhotosChange((current) =>
      current.map((photo) => (photo.id === photoId ? { ...photo, ...updates } : photo)),
    )
  }

  const toggleCamera = (mode = 'photo') => {
    setCameraError('')
    setNotice('')
    if (nativeCameraPreferred) {
      openNativeCamera(mode)
      return
    }
    if (cameraActive && cameraMode === mode) {
      setCameraActive(false)
      return
    }
    setCameraMode(mode)
    setCameraZoom(1)
    setCameraActive(true)
    if (mode === 'number') onNumberScannerRequested()
  }

  const openCropEditor = async (photo) => {
    setCropError('')
    try {
      const rotatedFile = await rotatePhotoFile(photo.file, photo.rotation || 0)
      const previewUrl = URL.createObjectURL(rotatedFile)
      setCropEditor({ photoId: photo.id, file: rotatedFile, previewUrl })
      setCropSelection({ x: 8, y: 8, width: 84, height: 84 })
    } catch (error) {
      setCropError(error.message)
    }
  }

  const updateCropSelection = (event, finish = false) => {
    const bounds = cropPreviewRef.current?.getBoundingClientRect()
    const start = cropDragRef.current
    if (!bounds || !start) return
    const point = {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    }
    const selection = cropRectFromDrag(start, point)
    if (!selection) return
    setCropSelection({
      x: selection.x * 100,
      y: selection.y * 100,
      width: selection.width * 100,
      height: selection.height * 100,
    })
    if (finish) cropDragRef.current = null
  }

  const startCropSelection = (event) => {
    if (!cropEditor) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const bounds = cropPreviewRef.current?.getBoundingClientRect()
    if (!bounds) return
    cropDragRef.current = {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    }
    setCropSelection({ x: cropDragRef.current.x * 100, y: cropDragRef.current.y * 100, width: 0, height: 0 })
  }

  const closeCropEditor = () => {
    if (cropEditor?.previewUrl) URL.revokeObjectURL(cropEditor.previewUrl)
    setCropEditor(null)
    setCropError('')
    cropDragRef.current = null
  }

  const applyPhotoCrop = async () => {
    if (!cropEditor) return
    try {
      const image = await imageFromFile(cropEditor.file)
      const crop = validateNormalizedPhotoCrop(cropSelection, image.width, image.height)
      if (!crop) {
        setCropError('Select a larger crop area. The selected area must be at least 32 pixels in each direction and stay inside the photo.')
        return
      }
      const { x, y, width, height } = crop
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) {
        setCropError('Image cropping is unavailable in this browser.')
        return
      }
      context.drawImage(image, x, y, width, height, 0, 0, width, height)
      const blob = await new Promise((resolve, reject) => canvas.toBlob(
        (value) => value ? resolve(value) : reject(new Error('Could not create the cropped photograph.')),
        'image/jpeg',
        0.96,
      ))
      const file = new File([blob], cropEditor.file.name.replace(/\.[^.]+$/, '') + '-crop.jpg', { type: 'image/jpeg' })
      const previewUrl = URL.createObjectURL(file)
      const oldPhoto = photos.find((photo) => photo.id === cropEditor.photoId)
      if (oldPhoto?.previewUrl) URL.revokeObjectURL(oldPhoto.previewUrl)
      onPhotosChange((current) => current.map((photo) => photo.id === cropEditor.photoId
        ? { ...photo, file, previewUrl, name: file.name, rotation: 0, cropToCard: false, numberCrop: false }
        : photo))
      closeCropEditor()
      setNotice('Cropped photograph applied. The original upload has not been overwritten.')
    } catch (error) {
      setCropError(error.message || 'The photograph could not be cropped. Please try again.')
    }
  }

  return (
    <section className="photo-studio" aria-label="Card photography">
      <div className="photo-studio__toolbar">
        <label className="form-field photo-role-picker">
          <span>Photograph side</span>
          <select value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)}>
            {photoRoles.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <div className="photo-studio__actions">
          <button className="button button--outline" type="button" onClick={() => toggleCamera('photo')}>
            <Camera size={15} /> {nativeCameraPreferred ? 'Take photo with iPhone' : cameraActive && cameraMode === 'photo' ? 'Close camera' : 'Open live camera'}
          </button>
          <button className="button button--gold" type="button" onClick={() => toggleCamera('number')}>
            <ScanLine size={15} /> {nativeCameraPreferred ? 'Take photo for number scan' : 'Camera card-number scanner'}
          </button>
          <button className="button button--outline" type="button" onClick={() => inputRef.current?.click()}>
            <Upload size={15} /> Upload photographs
          </button>
          <input
            ref={inputRef}
            className="sr-only"
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files)
              event.target.value = ''
            }}
          />
          <input
            ref={nativeCaptureInputRef}
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={captureNativeCameraPhoto}
          />
        </div>
      </div>
      {nativeCameraPreferred && (
        <p className="photo-message photo-message--native-camera">
          On iPhone, the system camera opens for a still photo. Take the picture and tap Use Photo; it will return here automatically.
        </p>
      )}

      {cameraActive && (
        <div className={`camera-panel ${cameraMode === 'number' ? 'camera-panel--number' : ''}`}>
          <div className={`camera-preview ${cameraMode === 'number' ? 'camera-preview--number' : ''}`} ref={previewRef}>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ transform: cameraZoomSupported ? 'none' : `scale(${cameraZoom})`, transformOrigin: 'center center' }}
            />
            {cameraMode === 'number'
              ? <span className="camera-number-frame" ref={numberFrameRef} aria-hidden="true" />
              : <span className="camera-frame" aria-hidden="true" />}
          </div>
          <div className="camera-controls">
            <span>
              {cameraMode === 'number' ? 'Card-number camera · keep the full OP/EB-XXX number inside the gold rectangle' : 'Live camera preview'}
              {' · '}{facingMode === 'environment' ? 'rear camera' : 'front camera'}
              {cameraMode === 'number' && !cameraZoomSupported ? ' · digital zoom fallback' : ''}
            </span>
            {cameraMode === 'number' && (
              <div className="camera-focus-tools">
                <span>{focusStatus}</span>
                {cameraDiagnostics && (
                  <span>
                    Stream: {cameraDiagnostics.width} × {cameraDiagnostics.height}
                    {cameraDiagnostics.frameRate ? ` · ${Math.round(cameraDiagnostics.frameRate)} fps` : ''}
                    {cameraDiagnostics.zoom ? ` · hardware zoom ${Number(cameraDiagnostics.zoom).toFixed(1)}×` : ''}
                  </span>
                )}
                {lastCaptureInfo && <span>Last capture: {lastCaptureInfo}</span>}
                <button className="button button--outline" type="button" onClick={async () => {
                  const track = cameraTrackRef.current
                  const modes = track?.getCapabilities?.()?.focusMode || []
                  if (!track || !modes.length) {
                    setFocusStatus('Autofocus is controlled automatically by this device/browser')
                    return
                  }
                  try {
                    if (modes.includes('single-shot')) {
                      await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] })
                      setFocusStatus('Single autofocus requested')
                      if (modes.includes('continuous')) {
                        setTimeout(() => {
                          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] })
                            .then(() => setFocusStatus('Continuous autofocus restored'))
                            .catch(() => {})
                        }, 800)
                      }
                    } else if (modes.includes('continuous')) {
                      await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] })
                      setFocusStatus('Continuous autofocus refreshed')
                    }
                    const settings = track.getSettings?.() || {}
                    setCameraDiagnostics((current) => current ? {
                      ...current,
                      width: settings.width || current.width,
                      height: settings.height || current.height,
                      frameRate: settings.frameRate || current.frameRate,
                      focusMode: settings.focusMode || focusStatus,
                      zoom: settings.zoom || current.zoom,
                    } : current)
                  } catch {
                    setFocusStatus('Camera does not allow focus control from this browser')
                  }
                }}>Refocus camera</button>
              </div>
            )}
            {cameraMode === 'number' && (
              <label className="camera-zoom-control">
                <span>Camera zoom · {cameraZoom.toFixed(1)}×</span>
                <input type="range" min={cameraZoomRange.min} max={cameraZoomRange.max} step="0.1" value={cameraZoom} onChange={(event) => setCameraZoom(Number(event.target.value))} />
              </label>
            )}
            <div>
              <button
                className="button button--outline"
                type="button"
                onClick={() => setFacingMode((current) => current === 'environment' ? 'user' : 'environment')}
              >
                Switch camera
              </button>
              {cameraMode === 'number' && (
                <button className="button button--outline" type="button" onClick={() => nativeCaptureInputRef.current?.click()}>
                  <Camera size={15} /> Use iPhone camera (full quality)
                </button>
              )}
              <button className="button button--gold" type="button" disabled={isCapturing || !cameraDiagnostics} onClick={capturePhoto}>
                <Camera size={15} /> {isCapturing ? 'Capturing…' : !cameraDiagnostics ? 'Preparing camera…' : cameraMode === 'number' ? 'Capture card number' : 'Capture photograph'}
              </button>
            </div>
          </div>
        </div>
      )}

      {cropEditor && (
        <section className="photo-crop-editor" aria-label="Manual photo crop editor">
          <div className="photo-crop-editor__heading">
            <div>
              <p className="eyebrow"><Crop size={13} /> MANUAL PHOTO CROP</p>
              <h4>Drag around the part of the photo to keep</h4>
              <p>Move your finger from one corner to the opposite corner. The selected area becomes a new high-quality image used by the scanner.</p>
            </div>
            <button className="button button--quiet" type="button" onClick={closeCropEditor}><X size={14} /> Cancel</button>
          </div>
          <div
            className="photo-crop-editor__preview"
            ref={cropPreviewRef}
            onPointerDown={startCropSelection}
            onPointerMove={(event) => updateCropSelection(event)}
            onPointerUp={(event) => updateCropSelection(event, true)}
            onPointerCancel={() => { cropDragRef.current = null }}
            role="group"
            aria-label="Draw the manual crop rectangle"
          >
            <img src={cropEditor.previewUrl} alt="Photograph being cropped" draggable="false" />
            <div className="photo-crop-editor__shade" style={{ top: 0, left: 0, right: 0, height: cropSelection.y + '%' }} />
            <div className="photo-crop-editor__shade" style={{ top: cropSelection.y + '%', left: 0, width: cropSelection.x + '%', height: cropSelection.height + '%' }} />
            <div className="photo-crop-editor__shade" style={{ top: cropSelection.y + '%', right: 0, width: (100 - cropSelection.x - cropSelection.width) + '%', height: cropSelection.height + '%' }} />
            <div className="photo-crop-editor__shade" style={{ top: (cropSelection.y + cropSelection.height) + '%', left: 0, right: 0, bottom: 0 }} />
            <div className="photo-crop-editor__selection" style={{ left: cropSelection.x + '%', top: cropSelection.y + '%', width: cropSelection.width + '%', height: cropSelection.height + '%' }} />
          </div>
          {cropError && <p className="form-error" role="alert">{cropError}</p>}
          <div className="photo-crop-editor__actions">
            <button className="button button--outline" type="button" onClick={() => setCropSelection({ x: 0, y: 0, width: 100, height: 100 })}>Select full photo</button>
            <button className="button button--gold" type="button" onClick={applyPhotoCrop}>Apply crop</button>
          </div>
        </section>
      )}

      {cameraError && <p className="form-error photo-message" role="alert">{cameraError}</p>}
      {notice && <p className="form-notice photo-message" role="status">{notice}</p>}

      <div className="photo-studio__heading">
        <div>
          <p className="eyebrow">PHOTO REVIEW</p>
          <h3>{photos.length ? `${photos.length} photograph${photos.length === 1 ? '' : 's'} ready` : 'No photographs yet'}</h3>
        </div>
        {photos.length > 0 && <span>Review each image before saving</span>}
      </div>

      {photos.length ? (
        <div className="photo-grid">
          {photos.map((photo) => (
            <article className="photo-card" key={photo.id}>
              <div className={`photo-card__preview ${photo.cropToCard ? 'photo-card__preview--crop' : ''}`}>
                <img
                  src={photo.previewUrl}
                  alt={`${photoRoles.find(([value]) => value === photo.role)?.[1] || 'Card'} preview`}
                  style={{ transform: `rotate(${photo.rotation}deg)` }}
                />
                <button className="photo-remove" type="button" aria-label={`Remove ${photo.name}`} onClick={() => removePhoto(photo)}><X size={15} /></button>
              </div>
              <div className="photo-card__body">
                <span className="photo-card__name" title={photo.name}>{photo.name}</span>
                <label className="sr-only" htmlFor={`photo-role-${photo.id}`}>Photo side</label>
                <select
                  id={`photo-role-${photo.id}`}
                  value={photo.role}
                  onChange={(event) => updatePhoto(photo.id, { role: event.target.value })}
                >
                  {photoRoles.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
                <div className="photo-card__tools">
                  <button type="button" onClick={() => updatePhoto(photo.id, { rotation: (photo.rotation + 270) % 360 })} aria-label={`Rotate ${photo.name} left`}><RotateCw size={14} className="rotate-left" /> Left</button>
                  <button type="button" onClick={() => updatePhoto(photo.id, { rotation: (photo.rotation + 90) % 360 })} aria-label={`Rotate ${photo.name} right`}><RotateCw size={14} /> Right</button>
                  <button
                    className={cropEditor?.photoId === photo.id ? 'is-selected' : ''}
                    type="button"
                    onClick={() => openCropEditor(photo)}
                  >
                    <Crop size={12} /> Crop photo
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <button className="photo-dropzone" type="button" onClick={() => nativeCameraPreferred ? openNativeCamera('photo') : inputRef.current?.click()}>
          <ImagePlus size={23} />
          <strong>Add a card photograph</strong>
          <span>{nativeCameraPreferred ? 'Take a still photo with the iPhone camera, or use Upload photographs to choose existing images.' : 'Capture with your camera or choose one or more images from your device.'}</span>
        </button>
      )}
    </section>
  )
}
