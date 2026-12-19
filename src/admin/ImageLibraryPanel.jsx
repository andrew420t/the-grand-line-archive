import { useCallback, useEffect, useRef, useState } from 'react'
import { hasSupabaseConfig, isPreviewBuild } from '../lib/supabase.js'
import { Check, ImagePlus, PackagePlus, RefreshCw, ShieldAlert, Trash2, Upload } from 'lucide-react'
import './image-library-mobile.css'
import { deleteLibraryPhoto, listLibraryPhotos, uploadLibraryPhotos } from './productStorage'
import { getCatalogueCoverageReport, getCatalogueImageAuditInventory, getCatalogueImageGallery, saveCatalogueOverride, saveDonCardSetOverride } from './cardCatalogue'
import { loadAdminLibraryFileDraft, saveAdminLibraryFileDraft } from './adminDraftStorage'
import { readPersistentDraft, savePersistentDraft } from './persistentDraftStorage'
import { auditCatalogueImageRecord, buildImageAuditSummary, buildImageAuditLanguageReport, createCorrectedImageAuditRecord, isConfirmedMissingImageRecord, IMAGE_CHECK_STATUS, mapWithConcurrency, runResumableCatalogueAudit } from './imageAuditUtils.js'

const DON_SET_OPTIONS = [
  ...Array.from({ length: 18 }, (_, index) => 'OP-' + String(index + 1).padStart(2, '0')),
  ...Array.from({ length: 5 }, (_, index) => 'EB-' + String(index + 1).padStart(2, '0')),
  'PRB-01', 'PRB-02', 'OP14-EB04', 'OP15-EB04',
  ...Array.from({ length: 12 }, (_, index) => 'DP-' + String(index + 1).padStart(2, '0')),
  ...Array.from({ length: 36 }, (_, index) => 'ST-' + String(index + 1).padStart(2, '0')),
  'PROMO', 'Other Product',
]

export default function ImageLibraryPanel({ user, onAddCard }) {
  // Recovery writes are opt-in and must only be enabled in a Testing-Supabase preview environment.
  const imageRecoveryImportEnabled = isPreviewBuild && hasSupabaseConfig && import.meta.env.VITE_ENABLE_IMAGE_RECOVERY_IMPORT === 'true'
  const inputRef = useRef(null)
  const uploadLock = useRef(false)
  const deleteLock = useRef(false)
  const imageListRequestId = useRef(0)
  const referenceRequestId = useRef(0)
  const matrixCheckLock = useRef({ en: false, jp: false, cn: false })
  const auditPauseState = useRef({ en: false, jp: false, cn: false })
  const retryLock = useRef({ en: false, jp: false, cn: false })
  const donSetSaveLock = useRef(false)
  const [files, setFiles] = useState([])
  const [filesRestored, setFilesRestored] = useState(false)
  const [fileDraftWritable, setFileDraftWritable] = useState(false)
  const [fileDraftError, setFileDraftError] = useState('')
  const [images, setImages] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [deletingPath, setDeletingPath] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [coverage, setCoverage] = useState(null)
  const [coverageError, setCoverageError] = useState('')
  const [referenceImages, setReferenceImages] = useState([])
  const [referenceTotal, setReferenceTotal] = useState(0)
  const [referenceNextOffset, setReferenceNextOffset] = useState(0)
  const [referenceLoading, setReferenceLoading] = useState(false)
  const [referenceError, setReferenceError] = useState('')
  const [referenceFilterOptions, setReferenceFilterOptions] = useState({ languages: [], sets: [], cardNumberSets: [], rarities: [], cardTypes: [], colors: [], variants: [] })
  const [savedLibraryDraft] = useState(() => readPersistentDraft(user?.id, 'image-library', {}))
  const [referenceQuery, setReferenceQuery] = useState(() => savedLibraryDraft.referenceQuery || '')
  const [referenceCardNumber, setReferenceCardNumber] = useState(() => savedLibraryDraft.referenceCardNumber || '')
  const [referenceSort, setReferenceSort] = useState(() => savedLibraryDraft.referenceSort || 'card-number-asc')
  const [referenceLanguage, setReferenceLanguage] = useState(() => savedLibraryDraft.referenceLanguage || 'all')
  const [referenceSet, setReferenceSet] = useState(() => savedLibraryDraft.referenceSet || 'all')
  const [referenceCardNumberSet, setReferenceCardNumberSet] = useState(() => savedLibraryDraft.referenceCardNumberSet || 'all')
  const [referenceRarity, setReferenceRarity] = useState(() => savedLibraryDraft.referenceRarity || 'all')
  const [referenceCardType, setReferenceCardType] = useState(() => savedLibraryDraft.referenceCardType || 'all')
  const [referenceColor, setReferenceColor] = useState(() => savedLibraryDraft.referenceColor || 'all')
  const [referenceVariant, setReferenceVariant] = useState(() => savedLibraryDraft.referenceVariant || 'all')
  const [referenceImageStatus, setReferenceImageStatus] = useState(() => savedLibraryDraft.referenceImageStatus || 'all')
  const [failedReferenceIds, setFailedReferenceIds] = useState([])
  const [loadedReferenceIds, setLoadedReferenceIds] = useState([])
  const [referenceImageIndexes, setReferenceImageIndexes] = useState({})
  const [matrixRunning, setMatrixRunning] = useState(false)
  const [selectedAuditIds, setSelectedAuditIds] = useState({ en: [], jp: [], cn: [] })
  const [auditRetryProgress, setAuditRetryProgress] = useState({ en: null, jp: null, cn: null })
  const [auditCorrectionInputs, setAuditCorrectionInputs] = useState({})
  const [auditRecoveryInputs, setAuditRecoveryInputs] = useState({})
  const [selectedRecoveryIds, setSelectedRecoveryIds] = useState({ en: [], jp: [], cn: [] })
  const [auditRecoveryProgress, setAuditRecoveryProgress] = useState({ en: null, jp: null, cn: null })
  const [auditFilters, setAuditFilters] = useState({ en: {}, jp: {}, cn: {} })
  const [auditSessions, setAuditSessions] = useState(() => {
    const saved = readPersistentDraft(user?.id, 'image-audit-sessions', {
      en: { status: 'idle', results: [], total: 0, completed: 0, retryCount: 0, history: [], lastRunAt: null },
      jp: { status: 'idle', results: [], total: 0, completed: 0, retryCount: 0, history: [], lastRunAt: null },
      cn: { status: 'idle', results: [], total: 0, completed: 0, retryCount: 0, history: [], lastRunAt: null },
    })
    return Object.fromEntries(['en', 'jp', 'cn'].map((language) => {
      const session = saved?.[language] || { status: 'idle', results: [], total: 0, completed: 0, retryCount: 0, history: [], lastRunAt: null }
      return [language, { ...session, status: session.status === 'running' ? 'paused' : session.status }]
    }))
  })
  const [coverageLoading, setCoverageLoading] = useState(false)
  const [matrixReport, setMatrixReport] = useState(() => savedLibraryDraft.matrixReport || null)
  const [matrixResults, setMatrixResults] = useState(() => savedLibraryDraft.matrixResults || [])
  const [matrixError, setMatrixError] = useState('')
  const [donSetSelections, setDonSetSelections] = useState(() => savedLibraryDraft.donSetSelections || {})
  const [donSetSaving, setDonSetSaving] = useState('')
  const [donSetError, setDonSetError] = useState('')
  const [donSetNotice, setDonSetNotice] = useState('')

  const loadImages = useCallback(async () => {
    const requestId = ++imageListRequestId.current
    setLoading(true); setError('')
    try {
      const loadedImages = await listLibraryPhotos(user.id)
      if (requestId === imageListRequestId.current) setImages(loadedImages)
    } catch (loadError) {
      if (requestId === imageListRequestId.current) setError(loadError.message)
    } finally {
      if (requestId === imageListRequestId.current) setLoading(false)
    }
  }, [user.id])
  useEffect(() => {
    let active = true
    loadAdminLibraryFileDraft(user?.id)
      .then((restoredFiles) => {
        if (active) {
          setFiles(restoredFiles)
          setFileDraftWritable(true)
          setFilesRestored(true)
        }
      })
      .catch((restoreError) => {
        if (active) {
          setFileDraftError(restoreError.message || 'The saved image upload queue could not be restored.')
          setFilesRestored(true)
        }
      })
    return () => { active = false }
  }, [user?.id])

  useEffect(() => {
    if (!user?.id || !filesRestored || !fileDraftWritable) return undefined
    let active = true
    const save = () => {
      saveAdminLibraryFileDraft(user.id, files)
        .then(() => { if (active) setFileDraftError('') })
        .catch((saveError) => { if (active) setFileDraftError(saveError.message || 'The image upload queue could not be saved on this device.') })
    }
    save()
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', flushWhenHidden)
    window.addEventListener('pagehide', save)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', flushWhenHidden)
      window.removeEventListener('pagehide', save)
    }
  }, [user?.id, files, filesRestored, fileDraftWritable])

  useEffect(() => {
    if (!user?.id) return
    savePersistentDraft(user.id, 'image-library', {
      referenceQuery, referenceCardNumber, referenceSort, referenceLanguage, referenceSet, referenceCardNumberSet, referenceRarity, referenceCardType,
      referenceColor, referenceVariant, referenceImageStatus, donSetSelections, matrixReport, matrixResults,
    })
  }, [user?.id, referenceQuery, referenceCardNumber, referenceSort, referenceLanguage, referenceSet, referenceCardNumberSet, referenceRarity, referenceCardType, referenceColor, referenceVariant, referenceImageStatus, donSetSelections, matrixReport, matrixResults])

  useEffect(() => {
    loadImages()
    return () => { imageListRequestId.current += 1 }
  }, [loadImages])
  const loadCoverageReport = async () => {
    if (coverage || coverageLoading) return
    setCoverageLoading(true)
    setCoverageError('')
    try {
      setCoverage(await getCatalogueCoverageReport())
    } catch (loadError) {
      setCoverageError(loadError.message || 'Could not load catalogue coverage.')
    } finally {
      setCoverageLoading(false)
    }
  }

  const loadReferenceImages = useCallback(async (offset = 0) => {
    const requestId = ++referenceRequestId.current
    setReferenceLoading(true); setReferenceError('')
    // Clear the previous result set immediately when filters change. Otherwise
    // old cards remain visible under the new filter controls while the request
    // is pending, which looks like a filter mismatch.
    if (offset === 0) {
      setReferenceImages([])
      setReferenceTotal(0)
      setReferenceNextOffset(0)
      setFailedReferenceIds([])
      setLoadedReferenceIds([])
      setReferenceImageIndexes({})
    }
    try {
      const page = await getCatalogueImageGallery({
        offset, limit: 24, query: referenceQuery, cardNumber: referenceCardNumber, sortBy: referenceSort,
        language: referenceLanguage, set: referenceSet, cardNumberSet: referenceCardNumberSet, rarity: referenceRarity, cardType: referenceCardType,
        color: referenceColor, variant: referenceVariant, imageStatus: referenceImageStatus,
      })
      if (requestId !== referenceRequestId.current) return
      setReferenceImages((current) => {
        const combined = offset === 0 ? page.items : [...current, ...page.items]
        // Pagination can overlap if the underlying catalogue changes between
        // requests. Keep the first occurrence of each stable gallery entry ID.
        return [...new Map(combined.map((item) => [item.id, item])).values()]
      })
      setReferenceFilterOptions(page.filters || { languages: [], sets: [], cardNumberSets: [], rarities: [], cardTypes: [], colors: [], variants: [] })
      setReferenceTotal(page.total)
      setReferenceNextOffset(page.nextOffset)
    } catch (loadError) {
      if (requestId === referenceRequestId.current) setReferenceError(loadError.message)
    } finally {
      if (requestId === referenceRequestId.current) setReferenceLoading(false)
    }
  }, [referenceQuery, referenceCardNumber, referenceSort, referenceLanguage, referenceSet, referenceCardNumberSet, referenceRarity, referenceCardType, referenceColor, referenceVariant, referenceImageStatus])
  useEffect(() => {
    loadReferenceImages(0)
    return () => { referenceRequestId.current += 1 }
  }, [loadReferenceImages])

  useEffect(() => {
    savePersistentDraft(user?.id, 'image-audit-sessions', auditSessions)
  }, [user?.id, auditSessions])

  const runReferenceMatrixCheck = async (language, resume = false) => {
    if (!['en', 'jp', 'cn'].includes(language) || matrixCheckLock.current[language]) return
    matrixCheckLock.current[language] = true
    auditPauseState.current[language] = false
    setMatrixRunning(true); setMatrixError('')
    try {
      const inventory = await getCatalogueImageAuditInventory(language)
      const previous = auditSessions[language] || {}
      const priorResults = resume ? (previous.results || []) : []
      const completedIds = new Set(priorResults.map((item) => item.id))
      const pending = inventory.records.filter((item) => !completedIds.has(item.id))
      const startedAt = resume ? (previous.startedAt || new Date().toISOString()) : new Date().toISOString()
      setMatrixReport({ ...inventory, expectedTotal: inventory.total, missingSlots: [] })
      setAuditSessions((current) => ({
        ...current,
        [language]: { ...current[language], status: 'running', total: inventory.total, completed: priorResults.length, results: priorResults, startedAt, errorSummary: '' },
      }))
      const run = await runResumableCatalogueAudit(pending, {
        language,
        // Bounded parallelism: enough throughput for large inventories without
        // flooding the image proxy or browser connection pool.
        concurrency: 8,
        minConcurrency: 3,
        maxConcurrency: 16,
        isPaused: () => auditPauseState.current[language],
        auditRecord: (item, options) => auditCatalogueImageRecord(item, { ...options, attempts: 1, timeoutMs: 4500, retryDelayMs: 0, candidateMode: 'primary' }),
        progressEvery: 10,
        onBatch: (batch, progress) => setAuditSessions((current) => {
          const session = current[language] || {}
          const byId = new Map((session.results || []).map((item) => [item.id, item]))
          for (const result of batch) byId.set(result.id, result)
          const results = [...byId.values()]
          return { ...current, [language]: { ...session, status: auditPauseState.current[language] ? 'paused' : 'running', results, completed: progress.completed + priorResults.length, adaptiveConcurrency: progress.concurrency, retryCount: results.reduce((sum, item) => sum + (item.retryCount || 0), 0) } }
        }),
      })
      const resultsById = new Map(priorResults.map((item) => [item.id, item]))
      for (const item of run.results) resultsById.set(item.id, item)
      const results = [...resultsById.values()]
      const finishedAt = new Date().toISOString()
      setMatrixResults(results)
      setAuditSessions((current) => {
        const session = current[language] || {}
        const history = resume ? (session.history || []) : [...(session.history || []), { startedAt, finishedAt, total: inventory.total }]
        return { ...current, [language]: { ...session, status: 'complete', results, total: inventory.total, completed: results.length, retryCount: results.reduce((sum, item) => sum + (item.retryCount || 0), 0), lastRunAt: finishedAt, history } }
      })
    } catch (checkError) {
      setMatrixError(checkError.message || 'Could not build the complete catalogue image audit.')
      setAuditSessions((current) => ({ ...current, [language]: { ...current[language], status: 'error', errorSummary: checkError.message || 'Audit failed' } }))
    } finally {
      matrixCheckLock.current[language] = false
      setMatrixRunning(matrixCheckLock.current.en || matrixCheckLock.current.jp || matrixCheckLock.current.cn)
    }
  }

  const runAllLanguageAudits = async () => {
    for (const language of ['en', 'jp', 'cn']) {
      await runReferenceMatrixCheck(language)
    }
  }

  const pauseReferenceAudit = (language) => {
    auditPauseState.current[language] = true
    setAuditSessions((current) => ({ ...current, [language]: { ...current[language], status: 'paused' } }))
  }

  const resumeReferenceAudit = (language) => {
    if (matrixCheckLock.current[language]) {
      auditPauseState.current[language] = false
      setAuditSessions((current) => ({ ...current, [language]: { ...current[language], status: 'running' } }))
      return
    }
    runReferenceMatrixCheck(language, true)
  }

  const retryAuditRecords = async (language, records) => {
    if (retryLock.current[language]) return
    const retryable = records.filter((item) => [
      IMAGE_CHECK_STATUS.TEMPORARY_FAILURE, IMAGE_CHECK_STATUS.TIMEOUT,
      ...(item.referenceCorrected ? [IMAGE_CHECK_STATUS.INVALID_URL] : []),
    ].includes(item.status))
    if (!retryable.length) return
    retryLock.current[language] = true
    let cursor = 0
    let completed = 0
    setMatrixError('')
    setAuditRetryProgress((current) => ({ ...current, [language]: { completed: 0, total: retryable.length } }))
    const worker = async () => {
      while (cursor < retryable.length) {
        const record = retryable[cursor++]
        let refreshed
        try {
          // A retry is deliberately more patient than the fast first pass.
          refreshed = await auditCatalogueImageRecord(record, { language, attempts: 1, timeoutMs: 5000, retryDelayMs: 0, candidateMode: 'primary' })
        } catch (retryError) {
          refreshed = { ...record, status: IMAGE_CHECK_STATUS.TEMPORARY_FAILURE, diagnostic: retryError.message || 'Retry request failed' }
        }
        setAuditSessions((current) => {
          const session = current[language] || {}
          const results = (session.results || []).map((item) => item.id === refreshed.id ? refreshed : item)
          return { ...current, [language]: { ...session, results, retryCount: results.reduce((sum, item) => sum + (item.retryCount || 0), 0) } }
        })
        completed += 1
        setAuditRetryProgress((current) => ({ ...current, [language]: { completed, total: retryable.length } }))
      }
    }
    try {
      // Bounded retry concurrency avoids serial multi-hour retries and avoids
      // overwhelming the image proxy when many first-pass requests timed out.
      await Promise.all(Array.from({ length: Math.min(6, retryable.length) }, worker))
      setSelectedAuditIds((current) => ({ ...current, [language]: [] }))
    } finally {
      retryLock.current[language] = false
      setAuditRetryProgress((current) => ({ ...current, [language]: null }))
    }
  }

  const correctAndRetryAuditRecord = async (language, record) => {
    try {
      const correctedRecord = createCorrectedImageAuditRecord(
        record,
        auditCorrectionInputs[record.id],
        language,
      )
      await saveCatalogueOverride({
        form: {
          card_number: record.cardNumber,
          name: record.name || record.cardNumber,
          language: language === 'jp' ? 'Japanese' : language === 'cn' ? 'Chinese (CN)' : 'English',
          set_code: record.setCode || '',
          variant_label: record.variantLabel || record.variant || '',
          reference_printing_key: record.printingKey,
          reference_image_url: correctedRecord.imageUrl,
          reference_image_source: 'Administrator-corrected image reference',
        },
        userId: user?.id,
      })
      setMatrixError('')
      const refreshed = await auditCatalogueImageRecord(correctedRecord, {
        language, attempts: 3, timeoutMs: 12000, retryDelayMs: 500,
      })
      setAuditSessions((current) => {
        const session = current[language] || {}
        const results = (session.results || []).map((item) => item.id === refreshed.id ? refreshed : item)
        return { ...current, [language]: { ...session, results, retryCount: results.reduce((sum, item) => sum + (item.retryCount || 0), 0) } }
      })
      setAuditCorrectionInputs((current) => {
        const next = { ...current }
        delete next[record.id]
        return next
      })
    } catch (correctionError) {
      setMatrixError(correctionError.message || 'Could not correct and retry this image reference.')
    }
  }

  const discoverMissingImageCandidates = async (language, records) => {
    if (!['en', 'jp', 'cn'].includes(language) || auditRecoveryProgress[language]) return
    const missingIds = new Set(records.filter((item) => isConfirmedMissingImageRecord(item, language)).map((item) => item.id))
    if (!missingIds.size) return
    setAuditRecoveryProgress((current) => ({ ...current, [language]: { completed: 0, total: missingIds.size, mode: 'discovering' } }))
    setMatrixError('')
    try {
      // Rebuild the inventory so this action uses the latest source candidate
      // descriptors, rather than relying on an older browser-persisted audit.
      const inventory = await getCatalogueImageAuditInventory(language)
      const candidates = inventory.records.filter((item) => missingIds.has(item.id))
      let completed = 0
      const refreshed = await mapWithConcurrency(candidates, 6, async (record) => {
        const result = await auditCatalogueImageRecord(record, {
          language, attempts: 1, timeoutMs: 5000, retryDelayMs: 0,
        })
        completed += 1
        setAuditRecoveryProgress((current) => ({ ...current, [language]: { completed, total: candidates.length, mode: 'discovering' } }))
        setAuditSessions((current) => {
          const session = current[language] || {}
          const byId = new Map((session.results || []).map((item) => [item.id, item]))
          byId.set(result.id, result)
          return { ...current, [language]: { ...session, results: [...byId.values()] } }
        })
        return result
      })
      const exact = refreshed.filter((item) => item.status === IMAGE_CHECK_STATUS.EXACT_LOADED).length
      const alternate = refreshed.filter((item) => item.status === IMAGE_CHECK_STATUS.ALTERNATIVE_LOADED).length
      const fallback = refreshed.filter((item) => item.status === IMAGE_CHECK_STATUS.BASE_FALLBACK_LOADED).length
      const withoutCandidates = refreshed.filter((item) => item.status === IMAGE_CHECK_STATUS.NO_REFERENCE || item.diagnostic === 'candidate-language-or-identity-unverified').length
      setMatrixError(
        candidates.length
          ? 'Checked the catalogue\'s available image candidates for ' + refreshed.length + ' confirmed-missing record(s): ' +
            exact + ' exact printing match(es), ' + alternate + ' same-card alternate(s), ' +
            fallback + ' base-card fallback(s), ' + withoutCandidates + ' with no usable candidate. ' +
            'This checks indexed catalogue/source references; it does not search the open web. Fallbacks are not exact-printing matches and were not imported.'
          : 'No current catalogue inventory records matched the confirmed-missing audit IDs. Run a fresh image audit before trying candidate discovery again.'
      )
    } catch (discoveryError) {
      setMatrixError(discoveryError.message || 'Automatic image candidate discovery failed.')
    } finally {
      setAuditRecoveryProgress((current) => ({ ...current, [language]: null }))
    }
  }

  const importConfirmedMissingImages = async (language, records) => {
    if (!imageRecoveryImportEnabled) {
      setMatrixError('Image recovery import is disabled until the preview is explicitly configured for Testing Supabase.')
      return
    }
    const selectedIds = new Set(selectedRecoveryIds[language] || [])
    const eligible = records.filter((item) =>
      selectedIds.has(item.id) && isConfirmedMissingImageRecord(item, language) &&
      String(auditRecoveryInputs[item.id] || '').trim()
    )
    if (!eligible.length || auditRecoveryProgress[language]) return
    setAuditRecoveryProgress((current) => ({ ...current, [language]: { completed: 0, total: eligible.length } }))
    setMatrixError('')
    let completed = 0
    const imported = []
    const failures = []
    for (const record of eligible) {
      try {
        const corrected = createCorrectedImageAuditRecord(record, auditRecoveryInputs[record.id], language)
        const verified = await auditCatalogueImageRecord(corrected, {
          language, attempts: 3, timeoutMs: 12000, retryDelayMs: 500,
        })
        if (verified.status !== IMAGE_CHECK_STATUS.EXACT_LOADED) {
          throw new Error('The proposed image did not pass the live image check (' + verified.status + ').')
        }
        await saveCatalogueOverride({
          form: {
            card_number: record.cardNumber, name: record.name || record.cardNumber,
            language: language === 'jp' ? 'Japanese' : language === 'cn' ? 'Chinese (CN)' : 'English',
            set_code: record.setCode || '', variant_label: record.variantLabel || record.variant || '',
            reference_printing_key: record.printingKey || '',
            reference_image_url: verified.imageUrl || verified.candidateUrl,
            reference_image_source: 'Administrator-approved missing-image recovery',
          },
          userId: user?.id,
        })
        imported.push({ ...verified, status: IMAGE_CHECK_STATUS.EXACT_LOADED, referenceCorrected: true })
      } catch (recoveryError) {
        failures.push(record.cardNumber + ': ' + (recoveryError.message || 'Could not import image'))
      }
      completed += 1
      setAuditRecoveryProgress((current) => ({ ...current, [language]: { completed, total: eligible.length } }))
    }
    if (imported.length) {
      setAuditSessions((current) => {
        const session = current[language] || {}
        const byId = new Map((session.results || []).map((item) => [item.id, item]))
        imported.forEach((item) => byId.set(item.id, item))
        return { ...current, [language]: { ...session, results: [...byId.values()] } }
      })
      setAuditRecoveryInputs((current) => {
        const next = { ...current }
        imported.forEach((item) => delete next[item.id])
        return next
      })
      setSelectedRecoveryIds((current) => ({ ...current, [language]: (current[language] || []).filter((id) => !imported.some((item) => item.id === id)) }))
    }
    setMatrixError([
      imported.length ? imported.length + ' image reference(s) verified and saved for ' + language.toUpperCase() + '.' : '',
      failures.length ? 'Not imported: ' + failures.join('; ') : '',
    ].filter(Boolean).join(' '))
    setAuditRecoveryProgress((current) => ({ ...current, [language]: null }))
  }

  const saveDonSet = async (item) => {
    if (donSetSaveLock.current) return
    const setCode = donSetSelections[item.id] || (item.setCode && item.setCode !== 'DON!!' ? item.setCode : '')
    if (!setCode) { setDonSetError('Choose the source set for this DON!! printing first.'); return }
    donSetSaveLock.current = true
    setDonSetSaving(item.id); setDonSetError(''); setDonSetNotice('')
    try {
      await saveDonCardSetOverride({
        printingKey: item.printingKey,
        language: item.language,
        setCode,
        userId: user?.id,
        sourceNote: 'Manually assigned after checking Bandai DON!! reference list',
      })
      setDonSetNotice(`Saved ${item.cardNumber} as ${setCode}.`)
      await loadReferenceImages(0)
    } catch (saveError) {
      setDonSetError(saveError.message || 'Could not save the DON!! source-set assignment.')
    } finally {
      donSetSaveLock.current = false
      setDonSetSaving('')
    }
  }

  const chooseFiles = (fileList) => {
    if (uploadLock.current) { setError('Wait for the current upload to finish before adding more files.'); return }
    const allSelected = [...fileList]
    const selected = allSelected.filter((file) => file.type.startsWith('image/'))
    const rejectedCount = allSelected.length - selected.length
    const remaining = Math.max(0, 30 - files.length)
    const accepted = selected.slice(0, remaining)
    setFiles((current) => [...current, ...accepted])
    const messages = []
    if (rejectedCount) messages.push(`${rejectedCount} non-image file${rejectedCount === 1 ? ' was' : 's were'} skipped.`)
    if (selected.length > remaining) messages.push('The image library accepts up to 30 files per upload batch; extra images were skipped.')
    setError(messages.join(' '))
    setNotice(accepted.length ? `${accepted.length} image${accepted.length === 1 ? '' : 's'} ready to upload.` : '')
  }
  const upload = async () => {
    if (!files.length || uploadLock.current) return
    uploadLock.current = true
    setBusy(true); setError(''); setNotice('')
    try {
      const saved = await uploadLibraryPhotos({ userId: user.id, files })
      setFiles((current) => current.filter((file) => !files.includes(file)))
      setNotice(`${saved.length} image${saved.length === 1 ? '' : 's'} saved to your image library.`)
      await loadImages()
    } catch (uploadError) { setError(uploadError.message) }
    finally { uploadLock.current = false; setBusy(false) }
  }
  const removeImage = async (image) => {
    if (deleteLock.current) return
    if (!window.confirm('Delete this image from the library?')) return
    deleteLock.current = true
    setDeletingPath(image.path); setError(''); setNotice('')
    try {
      await deleteLibraryPhoto(image.path)
      setImages((current) => current.filter((entry) => entry.path !== image.path))
      setNotice('Image deleted from the library.')
    } catch (deleteError) { setError(deleteError.message) }
    finally { deleteLock.current = false; setDeletingPath('') }
  }

  return (
    <section className="admin-view image-library-panel">
      <div className="admin-view-heading">
        <div><p className="eyebrow"><ImagePlus size={14} /> IMAGE LIBRARY</p><h2>Your image library.</h2>
          <p>Upload and reuse your own card photographs. Your saved images stay separate from catalogue reference artwork and are only added to a product when you choose.</p></div>
        <button className="button button--outline" type="button" onClick={loadImages} disabled={loading}><RefreshCw size={14} /> Refresh library</button>
      </div>
      <div className="photo-dropzone image-library-dropzone" role="button" tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click() }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); chooseFiles(event.dataTransfer.files) }}>
        <ImagePlus size={26} /><strong>Select or drop card images here</strong>
        <span>Choose one photo or multiple photos. Images are resized and saved as JPEGs.</span>
        <button className="button button--outline" type="button" onClick={(event) => { event.stopPropagation(); inputRef.current?.click() }}><Upload size={14} /> Choose images</button>
        <input ref={inputRef} className="sr-only" type="file" accept="image/*" multiple onChange={(event) => { if (event.target.files) chooseFiles(event.target.files); event.target.value = '' }} />
      </div>
      {files.length > 0 && <div className="image-library-queue">
        <div className="admin-view-heading"><div><p className="eyebrow">UPLOAD QUEUE</p><h3>{files.length} image{files.length === 1 ? '' : 's'} selected</h3></div>
          <button className="button button--gold" type="button" disabled={busy} onClick={upload}><Upload size={14} /> {busy ? 'Uploading…' : 'Upload to image storage'}</button></div>
        <ul>{files.map((file, index) => <li key={`${file.name}-${file.lastModified}-${index}`}>{file.name} <span>{(file.size / 1024 / 1024).toFixed(1)} MB</span></li>)}</ul>
        <button className="button button--outline" type="button" disabled={busy} onClick={() => setFiles([])}>Clear selection</button>
      </div>}
      {fileDraftError && <div className="error-notice"><ShieldAlert size={15} /><span>{fileDraftError}</span></div>}
      {!filesRestored && <p className="admin-muted">Restoring the saved image upload queue…</p>}
      {error && <div className="error-notice"><ShieldAlert size={15} /><span>{error}</span></div>}
      {notice && <div className="success-notice"><Check size={15} /><span>{notice}</span></div>}
      <div className="photo-studio__heading"><div><p className="eyebrow">SAVED PHOTOGRAPHS</p><h3>{images.length} image{images.length === 1 ? '' : 's'} in storage</h3></div></div>
      {loading ? <div className="loading-state">Loading image library…</div> : images.length ? (
        <div className="photo-grid image-library-grid">{images.map((image) => <article className="photo-card" key={image.path}>
          <div className="photo-card__preview"><img src={image.url} alt="Saved card photograph" loading="lazy" /></div>
          <div className="photo-card__body"><span className="photo-card__name" title={image.name}>{image.name}</span>
            <button className="button button--danger" type="button" disabled={Boolean(deletingPath)} onClick={() => removeImage(image)}><Trash2 size={14} /> {deletingPath === image.path ? 'Deleting…' : 'Delete image'}</button></div>
        </article>)}</div>
      ) : <div className="empty-catalogue"><ImagePlus size={24} /><h3>Your image library is empty.</h3><p>Upload card photographs above and they will be kept here for future card entries.</p></div>}
      <details className="image-library-disclosure image-library-diagnostics" onToggle={(event) => { if (event.currentTarget.open) loadCoverageReport() }}>
        <summary>
          <span className="image-library-disclosure__copy">
            <strong>Card Health Audit</strong>
            <small>Quickly check card image health, isolate genuine missing images, and recover uncertain checks without restarting the whole catalogue.</small>
          </span>
          <span className="image-library-disclosure__meta">Image finder <span aria-hidden="true">⌄</span></span>
        </summary>
        <section className="catalogue-health-panel">
          <div className="photo-studio__heading"><div><p className="eyebrow">CARD HEALTH · V2</p><h3>Fast, adaptive catalogue scan</h3></div></div>
          <p className="muted-copy">Choose one language or scan all three. The scanner starts with a safe request rate, increases speed when sources are healthy, and backs off automatically when they struggle. Same-origin Bandai images use lightweight HEAD checks; external image sources keep GET compatibility. Timeouts stay unresolved — they are never counted as missing.</p>
          <section className="catalogue-health-unassigned" aria-labelledby="catalogue-image-recovery-guide">
            <h4 id="catalogue-image-recovery-guide">Card image recovery guide</h4>
            <p className="muted-copy">Follow these steps in order to find the right artwork, attach it to the correct card printing, and verify that it appears in the catalogue.</p>
            <ol className="catalogue-health-guide__steps">
              <li><strong>1. Choose the language.</strong> In “Or scan one language”, tap <strong>Scan English</strong>, <strong>Scan Japanese</strong> or <strong>Scan Chinese</strong>. Only use “Scan all three languages” if you want to check every language. Wait until that language says <strong>complete</strong>. A paused or running scan is not a final result.</li>
              <li><strong>2. Open the missing-card list.</strong> In that language’s results, tap <strong>Confirmed missing [language] images</strong> to expand the list. Do not use the timeout or temporary-failure rows as missing cards.</li>
              <li><strong>3. Search for image candidates.</strong> Inside the expanded list, tap <strong>Find possible images</strong>. Wait for the check to finish. Any candidates found appear underneath the matching card. Tap <strong>Open image</strong> to inspect a candidate.</li>
              <li><strong>4. If no candidate is right, find the image yourself.</strong> Open Bandai’s official card list using the link in the Card Reference Library, search for the exact card number, and check the language and printing. On iPhone, press and hold the correct card image and choose <strong>Copy</strong> or <strong>Copy Image Address</strong> if Safari offers it. Only use a trustworthy image source.</li>
              <li><strong>5. Select and enter the image.</strong> Return to the missing-card row. Tick <strong>Select</strong> for that card, then paste the image’s direct HTTPS address into <strong>Paste exact image URL (HTTPS)</strong>. Check the card number, language, set and parallel/variant again before saving.</li>
              <li><strong>6. Save only when the save button is enabled.</strong> Tap <strong>Save verified image references</strong>. The site checks the image before saving it to the exact printing. If the button is disabled and the page says saving is disabled on the live site, that is an intentional safety restriction—not an error. Do not try to bypass it.</li>
              <li><strong>7. Confirm the repair.</strong> Re-run the image check for the card. Make sure the exact artwork loads against the intended printing. If it does not pass, leave it unresolved and do not count it as repaired.</li>
              <li><strong>8. Retry uncertain checks separately.</strong> Use <strong>Retry all temporary failures and timeouts</strong> for timeouts and temporary errors. Never treat those as missing images or paste a guessed image.</li>
            </ol>
          </section>
          <div className="catalogue-reference-actions"><button className="button button--gold" type="button" disabled={matrixRunning} onClick={runAllLanguageAudits}>{matrixRunning ? 'Scanning catalogue…' : 'Scan all three languages'}</button></div>
          <div className="catalogue-health-unassigned">
            <h4>Or scan one language</h4>
            <p className="muted-copy">Each language has separate results. You only need to scan the language you want to repair.</p>
            <div className="catalogue-reference-actions">
              <button className="button button--outline" type="button" disabled={matrixRunning} onClick={() => runReferenceMatrixCheck('en')}>{matrixRunning ? 'Scanning…' : 'Scan English'}</button>
              <button className="button button--outline" type="button" disabled={matrixRunning} onClick={() => runReferenceMatrixCheck('jp')}>{matrixRunning ? 'Scanning…' : 'Scan Japanese'}</button>
              <button className="button button--outline" type="button" disabled={matrixRunning} onClick={() => runReferenceMatrixCheck('cn')}>{matrixRunning ? 'Scanning…' : 'Scan Chinese'}</button>
            </div>
            <div className="catalogue-reference-actions">
              {['en', 'jp', 'cn'].map((language) => {
                const session = auditSessions[language] || {}
                const label = language === 'en' ? 'English' : language === 'jp' ? 'Japanese' : 'Chinese (CN)'
                const languageReport = buildImageAuditLanguageReport(language, session)
                const counts = languageReport.counts
                const filter = auditFilters[language] || {}
                const valuesFor = (field) => [...new Set((session.results || []).map((item) => item[field]).filter(Boolean))].sort()
                const visibleRecords = (session.results || []).filter((item) =>
                  (!filter.set || item.setCode === filter.set) &&
                  (!filter.rarity || item.rarity === filter.rarity) &&
                  (!filter.cardType || item.category === filter.cardType) &&
                  (!filter.variant || item.variant === filter.variant) &&
                  (!filter.status || item.status === filter.status) &&
                  (!filter.candidateType || (item.candidateResults || []).some((candidate) => candidate.candidateKind === filter.candidateType))
                )
                return <div className="catalogue-health-unassigned" key={language}>
                  <strong>{label} audit · {session.status || 'idle'}</strong>
                  <p className="muted-copy">{session.completed || 0}/{session.total || 0} completed · {Math.max(0, (session.total || 0) - (session.completed || 0))} remaining · {session.retryCount || 0} retries · {session.adaptiveConcurrency || 8} parallel · last run {session.lastRunAt ? new Date(session.lastRunAt).toLocaleString() : 'never'}</p>
                  <p className="muted-copy">Exact {counts[IMAGE_CHECK_STATUS.EXACT_LOADED] || 0} · Alternative {counts[IMAGE_CHECK_STATUS.ALTERNATIVE_LOADED] || 0} · Base fallback {counts[IMAGE_CHECK_STATUS.BASE_FALLBACK_LOADED] || 0} · Missing {counts[IMAGE_CHECK_STATUS.MISSING] || 0} · Temporary {counts[IMAGE_CHECK_STATUS.TEMPORARY_FAILURE] || 0} · Timeouts {counts[IMAGE_CHECK_STATUS.TIMEOUT] || 0} · Invalid {counts[IMAGE_CHECK_STATUS.INVALID_URL] || 0} · No reference {counts[IMAGE_CHECK_STATUS.NO_REFERENCE] || 0}</p>
                  <p className="muted-copy" role="status">{languageReport.complete ? (languageReport.uncertain.length ? 'Scan pass complete; some images remain unverified and need recovery.' : 'Audit complete for this discovered catalogue feed.') : session.status === 'running' ? 'Audit in progress — results are provisional.' : 'Audit not complete — do not treat these counts as final.'} Confirmed missing: {languageReport.confirmedMissing.length} · No reference: {languageReport.noReference.length} · Uncertain (timeouts/temporary): {languageReport.uncertain.length} · Invalid: {languageReport.invalid.length}</p>
                  <details className="catalogue-health-missing">
                    <summary>Confirmed missing {label} images ({languageReport.confirmedMissing.length})</summary>
                    {languageReport.confirmedMissing.length ? <>
                      <p className="muted-copy">These cards returned a definite missing-image response. First choose “Find possible images” to check existing catalogue references. Temporary errors and timeouts are not counted as missing.</p>
                      <div className="catalogue-health-table">
                        {languageReport.confirmedMissing.map((item) => <div className="catalogue-health-row" key={item.id}>
                          <label><input aria-label={'Select ' + item.cardNumber + ' for image recovery'} type="checkbox" checked={(selectedRecoveryIds[language] || []).includes(item.id)} onChange={(event) => setSelectedRecoveryIds((current) => ({ ...current, [language]: event.target.checked ? [...(current[language] || []), item.id] : (current[language] || []).filter((id) => id !== item.id) }))} /> Select</label>
                          <strong>{item.setCode || 'Unassigned'} · {item.cardNumber}</strong>
                          <span>{item.name || ''} · {item.variantLabel || item.variant || 'Printing not specified'}</span>
                          <span>{item.printingKey || 'No printing key'} · {item.source || 'No source recorded'}</span>
                           {(item.candidateResults || []).length > 0 && <div className="catalogue-health-candidates"><strong>Possible images found</strong>{item.candidateResults.map((candidate, index) => <p key={candidate.candidateUrl + index} className="muted-copy">{candidate.candidateKind || 'Candidate'} · {candidate.status}{candidate.candidateSource ? ' · ' + candidate.candidateSource : ''} · <a href={candidate.candidateUrl} target="_blank" rel="noreferrer">Open image</a></p>)}</div>}
                          <input type="url" aria-label={'Replacement image URL for ' + item.cardNumber} placeholder="Paste exact image URL (HTTPS)" value={auditRecoveryInputs[item.id] || ''} onChange={(event) => setAuditRecoveryInputs((current) => ({ ...current, [item.id]: event.target.value }))} />
                        </div>)}
                      </div>
                      {!imageRecoveryImportEnabled && <p className="muted-copy" role="status">Saving image references is currently disabled on the live site. Candidate discovery is read-only; saving a replacement changes the catalogue database and needs separate approval.</p>}
                      <button className="button button--outline" type="button" disabled={!!auditRecoveryProgress[language]} onClick={() => discoverMissingImageCandidates(language, languageReport.confirmedMissing)}>
                        {auditRecoveryProgress[language]?.mode === 'discovering' ? 'Checking indexed candidates ' + auditRecoveryProgress[language].completed + '/' + auditRecoveryProgress[language].total + '…' : 'Find possible images'}
                      </button>
                      <button className="button button--outline" type="button" disabled={!imageRecoveryImportEnabled || !!auditRecoveryProgress[language] || !(selectedRecoveryIds[language] || []).some((id) => languageReport.confirmedMissing.some((item) => item.id === id && String(auditRecoveryInputs[item.id] || '').trim()))} onClick={() => importConfirmedMissingImages(language, languageReport.confirmedMissing)}>
                        {auditRecoveryProgress[language]?.mode !== 'discovering' && auditRecoveryProgress[language] ? 'Verifying and importing ' + auditRecoveryProgress[language].completed + '/' + auditRecoveryProgress[language].total + '…' : 'Save verified image references (' + (selectedRecoveryIds[language] || []).length + ')'}
                      </button>
                    </> : <p className="muted-copy">No confirmed missing images recorded in this session.</p>}
                  </details>
                  <div className="catalogue-reference-actions">
                    {[
                      ['set', 'Set', valuesFor('setCode')],
                      ['rarity', 'Rarity', valuesFor('rarity')],
                      ['cardType', 'Card type', valuesFor('category')],
                      ['variant', 'Variant', valuesFor('variant')],
                      ['status', 'Image status', Object.values(IMAGE_CHECK_STATUS)],
                      ['candidateType', 'Candidate type', ['exact', 'alternative', 'base-fallback']],
                    ].map(([key, label, options]) => <label key={key}>{label}
                      <select value={filter[key] || ''} onChange={(event) => setAuditFilters((current) => ({ ...current, [language]: { ...(current[language] || {}), [key]: event.target.value } }))}>
                        <option value="">All</option>
                        {options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </label>)}
                  </div>
                  <div className="catalogue-health-table">
                    {visibleRecords.filter((item) => ([IMAGE_CHECK_STATUS.TEMPORARY_FAILURE, IMAGE_CHECK_STATUS.TIMEOUT, IMAGE_CHECK_STATUS.INVALID_URL].includes(item.status))).slice(0, 100).map((item) => <div className="catalogue-health-row" key={item.id}>
                      <input aria-label={`Select ${item.cardNumber || item.id} for retry`} type="checkbox" checked={(selectedAuditIds[language] || []).includes(item.id)} onChange={(event) => setSelectedAuditIds((current) => ({ ...current, [language]: event.target.checked ? [...(current[language] || []), item.id] : (current[language] || []).filter((id) => id !== item.id) }))} />
                      <strong>{item.setCode || 'Unassigned'} · {item.cardNumber || 'No card number'}</strong>
                      <span>{item.status}{item.httpStatus ? ' · HTTP ' + item.httpStatus : ''}{item.upstreamStatus ? ' · upstream ' + item.upstreamStatus : ''}</span>
                      {item.status === IMAGE_CHECK_STATUS.INVALID_URL ? <>
                        <input aria-label={`Corrected image URL for ${item.cardNumber || item.id}`} type="url" value={auditCorrectionInputs[item.id] || ''} onChange={(event) => setAuditCorrectionInputs((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="https://… or /_card-image/…" />
                        <button className="button button--outline" type="button" disabled={!String(auditCorrectionInputs[item.id] || '').trim()} onClick={() => correctAndRetryAuditRecord(language, item)}>Approve image reference & save</button>
                      </> : <button className="button button--outline" type="button" onClick={() => retryAuditRecords(language, [item])}>Retry</button>}
                    </div>)}
                  </div>
                  {auditRetryProgress[language] && <p className="muted-copy" role="status">Retrying {auditRetryProgress[language].completed}/{auditRetryProgress[language].total} uncertain image checks…</p>}
                  <button className="button button--outline" type="button" disabled={!!auditRetryProgress[language] || !(selectedAuditIds[language] || []).length} onClick={() => retryAuditRecords(language, (session.results || []).filter((item) => (selectedAuditIds[language] || []).includes(item.id)))}>Retry selected ({(selectedAuditIds[language] || []).length})</button>
                  <button className="button button--outline" type="button" disabled={!!auditRetryProgress[language] || !(session.results || []).some((item) => [IMAGE_CHECK_STATUS.TEMPORARY_FAILURE, IMAGE_CHECK_STATUS.TIMEOUT].includes(item.status))} onClick={() => retryAuditRecords(language, (session.results || []).filter((item) => [IMAGE_CHECK_STATUS.TEMPORARY_FAILURE, IMAGE_CHECK_STATUS.TIMEOUT].includes(item.status)))}>Retry all temporary failures and timeouts</button>
                  <div className="catalogue-reference-actions">
                    <button className="button button--outline" type="button" disabled={matrixRunning} onClick={() => runReferenceMatrixCheck(language)}>{session.results?.length ? 'Restart ' + label : 'Start ' + label}</button>
                    {session.status === 'running' && <button className="button button--outline" type="button" onClick={() => pauseReferenceAudit(language)}>Pause</button>}
                    {(session.status === 'paused' || session.status === 'error') && <button className="button button--outline" type="button" onClick={() => resumeReferenceAudit(language)}>Resume</button>}
                  </div>
                </div>
              })}
            </div>
            {matrixError && <p className="form-error">{matrixError}</p>}
            {matrixReport && (() => {
              const summary = buildImageAuditSummary([
                ...matrixResults.map((item) => ({
                  status: item.status === 'loaded' ? IMAGE_CHECK_STATUS.EXACT_LOADED
                    : item.status === 'fallback-loaded' ? IMAGE_CHECK_STATUS.FALLBACK_LOADED
                      : item.status === 'failed' ? IMAGE_CHECK_STATUS.TEMPORARY_FAILURE
                        : item.status === 'missing-url' ? IMAGE_CHECK_STATUS.MISSING
                          : item.status,
                })),
                ...matrixReport.missingSlots.map(() => ({ status: IMAGE_CHECK_STATUS.MISSING })),
              ], matrixReport.expectedTotal)
              return <p className="muted-copy">
                {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.EXACT_LOADED).length} exact loaded · {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.ALTERNATIVE_LOADED).length} alternative loaded · {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.BASE_FALLBACK_LOADED).length} base fallback loaded · {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.MISSING).length} confirmed missing · {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.TEMPORARY_FAILURE).length} temporary failures · {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.TIMEOUT).length} timed out · {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.INVALID_URL).length} invalid URLs · {matrixResults.filter((item) => item.status === IMAGE_CHECK_STATUS.NO_REFERENCE).length} no image reference · {summary.remaining} unchecked ({matrixReport.expectedTotal} discovered records; {String(matrixReport.language || 'en').toUpperCase()}).
              </p>
            })()}
            {matrixReport && <details className="catalogue-health-missing">
              <summary>View image-by-image results ({matrixResults.length})</summary>
              <div className="catalogue-health-table">
                {matrixResults.map((item) => <div className="catalogue-health-row" key={item.id}>
                  <strong>{item.setCode || 'Unassigned'} · {item.cardNumber || 'No card number'}</strong>
                  <span>{item.languageCode?.toUpperCase() || String(matrixReport.language || 'en').toUpperCase()}</span>
                  <span>{item.status}{item.httpStatus ? ' · HTTP ' + item.httpStatus : ''}{item.upstreamStatus ? ' · upstream ' + item.upstreamStatus : ''}{item.proxyError ? ' · ' + item.proxyError : ''}{item.checkedAt ? ' · checked ' + new Date(item.checkedAt).toLocaleString() : ''} · {item.source || 'No image source'}</span>
                  <details><summary>Candidate provenance ({item.candidateResults?.length || 0})</summary>
                    {(item.candidateResults || []).map((candidate, index) => <p key={candidate.candidateUrl + index} className="muted-copy">
                      {candidate.candidateKind || 'unknown'} · {candidate.candidateSource || 'unknown source'} · {candidate.candidateUrl}
                      {candidate.httpStatus ? ' · HTTP ' + candidate.httpStatus : ''}{candidate.upstreamStatus ? ' · upstream ' + candidate.upstreamStatus : ''}{candidate.proxyError ? ' · ' + candidate.proxyError : ''}{candidate.checkedAt ? ' · ' + new Date(candidate.checkedAt).toLocaleString() : ''}
                    </p>)}
                  </details>
                </div>)}
              </div>
            </details>}
          </div>
          {coverageError && <div className="error-notice"><ShieldAlert size={15} /><span>{coverageError}</span></div>}
          {coverageLoading && <div className="loading-state">Loading source coverage…</div>}
          {coverage && <>
            <div className="overview-metrics">
              <article className="overview-metric"><strong>{coverage.cards.toLocaleString()}</strong><span>Card records</span></article>
              <article className="overview-metric"><strong>{coverage.printings.toLocaleString()}</strong><span>Printings / variants</span></article>
              <article className="overview-metric"><strong>{coverage.withOfficialImage.toLocaleString()}</strong><span>Exact official image locators</span></article>
              <article className="overview-metric"><strong>{coverage.withFallbackImage?.toLocaleString() || 0}</strong><span>Base image fallbacks</span></article>
              <article className="overview-metric"><strong>{coverage.withoutImageLocator.toLocaleString()}</strong><span>Missing source locators</span></article>
            </div>
            <p className="muted-copy">Source snapshot: {coverage.sourceGeneratedAt ? new Date(coverage.sourceGeneratedAt).toLocaleDateString() : 'date unavailable'} · {coverage.sourceAgeDays ?? 'unknown'} days old. Feed coverage is not the same as live image availability.</p>
            <p className="muted-copy">Image references in feed: English {coverage.languages.en?.withImage || 0}/{coverage.languages.en?.printings || 0} · Japanese {coverage.languages.jp?.withImage || 0}/{coverage.languages.jp?.printings || 0} · Chinese (CN) {coverage.languages.cn?.withImage || 0}/{coverage.languages.cn?.printings || 0}.</p>
            <div className="catalogue-health-unassigned">
              <strong>Catalogue record completeness is not yet proven.</strong>
              <p className="muted-copy">{coverage.expectedCoverage?.note || 'Set totals below count discovered feed rows only; independent expected-card inventories are required to identify catalogue records missing from the feed.'}</p>
              <p className="muted-copy">Discovered feed rows: {Object.entries(coverage.expectedCoverage?.availableFeedRecordsBySet || {}).sort(([a], [b]) => a.localeCompare(b)).map(([setCode, count]) => setCode + ' ' + count).join(' · ') || 'Not available'}</p>
              <p className="muted-copy">Missing catalogue records: not measurable without authoritative expected-card and printing inventories. Missing image references for records found in the feed are counted separately below.</p>
            </div>
            {coverage.sourceIsStale && <div className="catalogue-health-unassigned"><strong>Metadata feed is stale.</strong><p className="muted-copy">The Koala Kollect snapshot has not refreshed for more than seven days. Bandai's live card list may contain newer entries.</p></div>}
            <details className="catalogue-health-missing">
              <summary>Set-by-set totals ({Object.keys(coverage.sets).length} sets)</summary>
              <div className="catalogue-health-table">
                {Object.entries(coverage.sets).sort(([a], [b]) => a.localeCompare(b)).map(([code, stats]) => (
                  <div className="catalogue-health-row" key={code}><strong>{code}</strong><span>{stats.printings} printings</span><span>{stats.withImage} references · {stats.withoutImage} missing · {stats.withFallbackImage || 0} fallback</span></div>
                ))}
              </div>
            </details>
            <details className="catalogue-health-missing">
              <summary>Missing source-image samples ({coverage.missingImageTotal?.toLocaleString() || 0} total; first {coverage.missingImageSamples?.length || 0})</summary>
              <p className="muted-copy">These records have no image locator in the metadata snapshot. A fallback source may still display artwork in the gallery.</p>
              {coverage.missingImageSamples?.length > 0 ? <div className="catalogue-health-table">
                {coverage.missingImageSamples.map((item) => (
                  <div className="catalogue-health-row" key={item.printingKey}>
                    <strong>{item.cardNumber || 'No card number'}</strong>
                    <span>{String(item.language || 'unknown').toUpperCase()} · {item.sourceSite}</span>
                    <span>{[item.rarity, item.variant].filter(Boolean).join(' / ') || 'Not supplied'} · {item.setCode || item.numberPrefixHint || 'Unassigned'}</span>
                  </div>
                ))}
              </div> : <p className="muted-copy">No source-image locator gaps were recorded.</p>}
            </details>
          </>}
        </section>
      </details>
      <details className="image-library-disclosure image-library-reference" open>
        <summary>
          <span className="image-library-disclosure__copy">
            <strong>Card reference library</strong>
            <small>Browse base cards, alternate printings, stamped prints and DON!! artwork. Your uploaded stock photos remain separate.</small>
          </span>
          <span className="image-library-disclosure__meta">{referenceTotal.toLocaleString()} references <span aria-hidden="true">⌄</span></span>
        </summary>
        <section className="catalogue-reference-gallery">
          <div className="photo-studio__heading">
            <div>
              <p className="eyebrow">SEARCH AND BROWSE</p>
              <h3>{referenceImages.length.toLocaleString()} of {referenceTotal.toLocaleString()} matching printings</h3>
              <p className="muted-copy">The release set identifies the product that contained a printing; the card-number set identifies the original set encoded in its card number. Special and parallel reprints can appear in a newer release while retaining an older card number. Filter both separately.</p>
            </div>
          </div>
          <p className="muted-copy">Displayed in this page: {loadedReferenceIds.length} images loaded · {failedReferenceIds.length} image URLs failed.</p>
          {failedReferenceIds.length > 0 && <button className="button button--outline" type="button" onClick={() => { setFailedReferenceIds([]); setLoadedReferenceIds([]); setReferenceImageIndexes({}) }}>Retry failed reference images</button>}
          <div className="catalogue-reference-filters catalogue-reference-filters--extended">
            <label className="form-field">
              <span>Search card name</span>
              <input type="search" value={referenceQuery} onChange={(event) => setReferenceQuery(event.target.value)} placeholder="Edward.Newgate or Karoo" />
            </label>
            <label className="form-field">
              <span>Card number</span>
              <input type="search" value={referenceCardNumber} onChange={(event) => setReferenceCardNumber(event.target.value)} placeholder="OP18-001" />
            </label>
            <label className="form-field">
              <span>Release set / product</span>
              <select value={referenceSet} onChange={(event) => setReferenceSet(event.target.value)}>
                <option value="all">All release sets</option>
                {referenceFilterOptions.sets.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Card-number set</span>
              <select value={referenceCardNumberSet} onChange={(event) => setReferenceCardNumberSet(event.target.value)}>
                <option value="all">All card-number sets</option>
                {(referenceFilterOptions.cardNumberSets || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Language / source</span>
              <select value={referenceLanguage} onChange={(event) => setReferenceLanguage(event.target.value)}>
                <option value="all">All languages</option>
                {referenceFilterOptions.languages.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Rarity</span>
              <select value={referenceRarity} onChange={(event) => setReferenceRarity(event.target.value)}>
                <option value="all">All rarities</option>
                {referenceFilterOptions.rarities.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Card type</span>
              <select value={referenceCardType} onChange={(event) => setReferenceCardType(event.target.value)}>
                <option value="all">All card types</option>
                {referenceFilterOptions.cardTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Colour</span>
              <select value={referenceColor} onChange={(event) => setReferenceColor(event.target.value)}>
                <option value="all">All colours</option>
                {referenceFilterOptions.colors.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Printing / variant</span>
              <select value={referenceVariant} onChange={(event) => setReferenceVariant(event.target.value)}>
                <option value="all">All variants</option>
                {referenceFilterOptions.variants.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Sort by card number</span>
              <select value={referenceSort} onChange={(event) => setReferenceSort(event.target.value)}>
                <option value="card-number-asc">Ascending (A–Z / 001–119)</option>
                <option value="card-number-desc">Descending (Z–A / 119–001)</option>
              </select>
            </label>
            <label className="form-field">
              <span>Image status</span>
              <select value={referenceImageStatus} onChange={(event) => setReferenceImageStatus(event.target.value)}>
                <option value="all">All image states</option>
                <option value="available">Has image reference</option>
                <option value="fallback">Base / alternate fallback</option>
                <option value="missing">Missing image reference</option>
              </select>
            </label>
          </div>
          <div className="catalogue-reference-actions">
            <button className="button button--quiet" type="button" onClick={() => {
              // Invalidate any in-flight page before resetting every filter.
              referenceRequestId.current += 1
              setReferenceQuery('')
              setReferenceCardNumber('')
              setReferenceSort('card-number-asc')
              setReferenceLanguage('all')
              setReferenceSet('all')
              setReferenceCardNumberSet('all')
              setReferenceRarity('all')
              setReferenceCardType('all')
              setReferenceColor('all')
              setReferenceVariant('all')
              setReferenceImageStatus('all')
              setReferenceImages([])
              setReferenceTotal(0)
              setReferenceNextOffset(0)
              setFailedReferenceIds([])
              setLoadedReferenceIds([])
              setReferenceImageIndexes({})
              setReferenceError('')
            }}>Clear all filters</button>
            <a className="muted-copy" href="https://en.onepiece-cardgame.com/cardlist/" target="_blank" rel="noopener noreferrer">Open Bandai’s full official card list ↗</a>
          </div>
          {donSetError && <div className="error-notice"><ShieldAlert size={15} /><span>{donSetError}</span></div>}
          {donSetNotice && <div className="success-notice"><Check size={15} /><span>{donSetNotice}</span></div>}
          {referenceError && <div className="error-notice"><ShieldAlert size={15} /><span>{referenceError}</span></div>}
          {referenceImages.length > 0 && <div className="photo-grid image-library-grid catalogue-reference-grid">
            {referenceImages.map((item) => {
              const candidates = item.imageUrls?.length ? item.imageUrls : [item.imageUrl, item.fallbackImageUrl].filter(Boolean)
              const imageIndex = referenceImageIndexes[item.id] || 0
              const currentImage = candidates[imageIndex]
              const isFailed = failedReferenceIds.includes(item.id)
              return <article className="photo-card" key={item.id}>
                <div className="photo-card__preview">
                  {currentImage && !isFailed ? <img
                    key={item.id + ':' + imageIndex}
                    src={currentImage}
                    alt={item.name ? item.name + ' ' + item.cardNumber : 'One Piece card ' + item.cardNumber}
                    loading="lazy"
                    referrerPolicy="strict-origin-when-cross-origin"
                    onLoad={() => {
                      setLoadedReferenceIds((current) => current.includes(item.id) ? current : [...current, item.id])
                      setFailedReferenceIds((current) => current.filter((id) => id !== item.id))
                    }}
                    onError={() => {
                      if (imageIndex + 1 < candidates.length) {
                        setReferenceImageIndexes((current) => ({ ...current, [item.id]: imageIndex + 1 }))
                      } else {
                        setLoadedReferenceIds((current) => current.filter((id) => id !== item.id))
                        setFailedReferenceIds((current) => current.includes(item.id) ? current : [...current, item.id])
                      }
                    }}
                  /> : <div className="empty-catalogue"><ImagePlus size={20} /><span>{isFailed ? 'All image sources failed' : 'No image reference yet'}</span></div>}
                </div>
                <div className="photo-card__body">
                  {item.cardNumber && item.cardNumber !== 'DON!!' && <span className="catalogue-card-number">CARD NO. {item.cardNumber}</span>}
                  <span className="photo-card__name" title={item.name || item.sourceText}>{item.name || item.sourceText || item.cardNumber || 'Unknown card'}</span>
                  <span className="muted-copy">{item.language} · Release set {item.setCode || 'Unassigned'} · {item.rarity || 'Rarity not listed'} · {item.variant || 'Base'}</span>
                  {item.cardNumberSet && <span className="muted-copy">Card-number set {item.cardNumberSet}{item.cardNumberSet !== item.setCode ? ' · reprint / cross-set printing' : ''}</span>}
                  <span className="muted-copy">{item.imageStatus === 'missing' ? 'Missing source image' : item.imageStatus === 'fallback' ? 'Fallback image · confirm exact finish' : item.source || 'Catalogue reference'}</span>
                  <button
                    className="button button--outline catalogue-reference-add"
                    type="button"
                    disabled={!onAddCard || !item.cardNumber}
                    onClick={() => onAddCard({
                      ...item,
                      imageUrl: currentImage || item.imageUrl,
                      imageUrls: candidates,
                    })}
                  >
                    <PackagePlus size={14} /> Add card
                  </button>
                  {item.officialListUrl && <a className="muted-copy" href={item.officialListUrl} target="_blank" rel="noopener noreferrer">Official card list ↗</a>}
                  {item.isDon && <div className="catalogue-don-set-assignment">
                    <label className="form-field"><span>DON!! source set</span><select value={donSetSelections[item.id] ?? (item.setCode !== 'DON!!' ? item.setCode : '')} onChange={(event) => setDonSetSelections((current) => ({ ...current, [item.id]: event.target.value }))}><option value="">Choose source set…</option>{DON_SET_OPTIONS.map((code) => <option key={code} value={code}>{code}</option>)}</select></label>
                    <button className="button button--outline" type="button" disabled={Boolean(donSetSaving)} onClick={() => saveDonSet(item)}>{donSetSaving === item.id ? 'Saving set…' : 'Save source set'}</button>
                    {item.setAssignmentSource && <span className="muted-copy">Set source: {item.setAssignmentSource}</span>}
                  </div>}
                </div>
              </article>
            })}
          </div>}
          {referenceNextOffset !== null && <button className="button button--outline" type="button" disabled={referenceLoading} onClick={() => loadReferenceImages(referenceNextOffset)}>{referenceLoading ? 'Loading references…' : 'Load more references'}</button>}
          {referenceLoading && referenceImages.length === 0 && <div className="loading-state">Loading card references…</div>}
          {!referenceLoading && referenceImages.length === 0 && !referenceError && <p className="muted-copy">No catalogue entries match those filters. Clear a filter or try a card number.</p>}
        </section>
      </details>

    </section>
  )
}