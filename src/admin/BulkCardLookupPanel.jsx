import { useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, ChevronDown, CircleHelp, FileSpreadsheet, ListChecks, LoaderCircle, Search, Trash2, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { findCatalogueMatches, catalogueMatchToForm } from './cardCatalogue'
import CatalogueMatchCard from './CatalogueMatchCard'
import ArchivePublicationControl from './ArchivePublicationControl'
import {
  BULK_CARD_REVIEW_FIELDS,
  compareBulkCardLookupFields,
  findUniqueCatalogueMatch,
  normalizeBulkCardNumber,
  parseBulkCardLookupInput,
} from './bulkCardLookup'
import {
  buildNewProductPayload,
  EXTENDED_CARD_COLUMNS,
  PRODUCT_STATUS,
  resolveSetIdForCode,
} from './productSchema'
import { isBulkImportDuplicate } from './bulkImportCsv'

const LOOKUP_CONCURRENCY = 4

function makeCatalogueDetails(match) {
  const form = catalogueMatchToForm(match)
  return {
    name: form.name,
    card_number: form.card_number,
    set_code: form.set_code,
    rarity: form.rarity,
    variant_label: form.variant_label,
    language: form.language,
    color: form.color,
    power: form.power,
    cost: form.cost,
    card_type: form.card_type,
    classification: form.classification,
    effect_text: form.effect_text,
    counter: form.counter,
    trigger_text: form.trigger_text,
    attributes: form.attributes,
    catalogue_match_id: form.catalogue_match_id,
    catalogue_printing_key: form.catalogue_printing_key,
    catalogue_reference_image_url: form.catalogue_reference_image_url,
    catalogue_reference_image_source: form.catalogue_reference_image_source,
  }
}

function distinctMatches(matches = []) {
  const seen = new Set()
  return matches.filter((match) => {
    const identity = [
      match.languageCode || match.language,
      match.printingKey || match.id,
      String(match.setCode || '').toUpperCase().replace(/[^A-Z0-9]/g, ''),
      String(match.variantLabel || match.variant || '').toLowerCase().replace(/[^a-z0-9]/g, ''),
    ].join('|')
    if (seen.has(identity)) return false
    seen.add(identity)
    return true
  })
}

function makeLookupRow(source, index, categories, sets) {
  const singleCards = categories.find((category) =>
    ['single cards', 'single card', 'cards'].includes(String(category.name || '').trim().toLowerCase()),
  )
  const initialSetCode = source.set_code || ''
  return {
    id: `lookup-${index + 1}-${source.card_number || 'invalid'}`,
    inputRow: source._row,
    card_number: source.card_number,
    raw_card_number: source.raw_card_number,
    entered: { ...source },
    details: {
      name: source.name || '',
      card_number: source.card_number || source.raw_card_number || '',
      set_code: initialSetCode,
      rarity: source.rarity || '',
      variant_label: source.variant_label || '',
      language: source.language || '',
      color: source.color || '',
      power: source.power || '',
      cost: source.cost || '',
      card_type: source.card_type || '',
      classification: source.classification || '',
      effect_text: source.effect_text || '',
      counter: source.counter || '',
      trigger_text: source.trigger_text || '',
      attributes: source.attributes || '',
      description: source.description || '',
      catalogue_match_id: '',
      catalogue_printing_key: '',
      catalogue_reference_image_url: '',
      catalogue_reference_image_source: '',
    },
    matches: [],
    selectedMatchId: '',
    manualVerified: false,
    approved: false,
    reviewed: false,
    editedFields: [],
    status: source.issue ? 'invalid' : 'pending',
    issue: source.issue || '',
    lookupError: '',
    setId: resolveSetIdForCode(sets, initialSetCode),
    categoryId: categories.find((category) => category.name === source.category_name)?.id || singleCards?.id || '',
    price_gbp: source.price_gbp || '',
    stock_quantity: source.stock_quantity || '1',
    condition: source.condition || 'Near Mint',
    imported: false,
  }
}

function applyCatalogueMatch(row, match, sets) {
  const catalogueDetails = makeCatalogueDetails(match)
  const details = { ...row.details }
  for (const field of BULK_CARD_REVIEW_FIELDS) {
    const key = field.key
    const uploaded = String(row.entered?.[key] ?? '').trim()
    const currentWasEdited = row.editedFields.includes(key)
    if (!uploaded && !currentWasEdited && String(catalogueDetails[key] ?? '') !== '') {
      details[key] = String(catalogueDetails[key])
    }
  }
  details.card_number = row.card_number
  if (!details.set_code) details.set_code = catalogueDetails.set_code || ''
  // The reference image and exact-printing provenance always follow the
  // currently selected candidate, including when the admin changes printings.
  details.catalogue_reference_image_url = catalogueDetails.catalogue_reference_image_url || ''
  details.catalogue_reference_image_source = catalogueDetails.catalogue_reference_image_source || ''
  details.catalogue_match_id = catalogueDetails.catalogue_match_id || ''
  details.catalogue_printing_key = catalogueDetails.catalogue_printing_key || ''
  const currentSet = row.setId
    ? sets.find((set) => String(set.id) === String(row.setId))
    : null
  const setId = currentSet || row.entered?.set_code
    ? row.setId || resolveSetIdForCode(sets, row.entered?.set_code)
    : resolveSetIdForCode(sets, catalogueDetails.set_code)
  return { ...row, details, catalogueDetails, selectedMatchId: match.id, setId, manualVerified: false, approved: false, status: 'review' }
}

function importIdentity(row) {
  return {
    card_number: row.details.card_number,
    set_code: row.details.set_code,
    variant_label: row.details.variant_label,
    language: row.details.language,
    catalogue_match_id: row.details.catalogue_match_id,
    catalogue_printing_key: row.details.catalogue_printing_key,
  }
}

function duplicateKind(row, rows, products, sets) {
  const candidate = importIdentity(row)
  const existing = products.find((product) => isBulkImportDuplicate({
    card_number: product.raw?.card_number,
    set_code: product.setCode || sets.find((set) => String(set.id) === String(product.raw?.set_id))?.code || '',
    variant_label: product.raw?.variant_label,
    language: product.raw?.language,
    catalogue_match_id: product.raw?.catalogue_match_id,
    catalogue_printing_key: product.raw?.catalogue_printing_key,
  }, candidate))
  if (existing) return { type: 'inventory', name: existing.name }
  const earlier = rows.find((other) => other.id !== row.id && rows.indexOf(other) < rows.indexOf(row) &&
    isBulkImportDuplicate(importIdentity(other), candidate))
  return earlier ? { type: 'batch', name: earlier.details.name || earlier.card_number } : null
}

function statusLabel(row, duplicate) {
  if (row.imported) return 'Imported'
  if (duplicate) return duplicate.type === 'inventory' ? 'Already in inventory' : 'Duplicate in this batch'
  if (row.approved) return row.manualVerified ? 'Manually approved' : 'Approved'
  if (row.status === 'pending') return 'Waiting for lookup'
  if (row.status === 'looking') return 'Looking up…'
  if (row.status === 'invalid') return row.issue || 'Invalid number'
  if (row.status === 'not-found') return 'No catalogue result'
  if (row.status === 'error') return 'Lookup error'
  if (row.status === 'choice') return 'Choose a printing'
  if (row.status === 'review') return 'Needs review'
  return 'Needs review'
}

function canApprove(row) {
  const price = row.price_gbp === '' ? 0 : Number(row.price_gbp)
  const quantity = row.stock_quantity === '' ? 1 : Number(row.stock_quantity)
  const selectedMatch = row.matches.find((match) => match.id === row.selectedMatchId)
  const verifiedCataloguePrinting = selectedMatch && !selectedMatch.officialImageOnly
  return Boolean(
    row.reviewed &&
    normalizeBulkCardNumber(row.details.card_number) === row.card_number &&
    String(row.details.name || '').trim() &&
    Number.isFinite(price) && price >= 0 &&
    Number.isInteger(quantity) && quantity >= 0 &&
    (verifiedCataloguePrinting || row.manualVerified),
  )
}

function updateRow(rows, rowId, updater) {
  return rows.map((row) => row.id === rowId ? updater(row) : row)
}

export default function BulkCardLookupPanel({ products, categories, sets, user, onSaved }) {
  const [inputText, setInputText] = useState('')
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState([])
  const [loadingFile, setLoadingFile] = useState(false)
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupProgress, setLookupProgress] = useState({ complete: 0, total: 0 })
  const [expandedRow, setExpandedRow] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [error, setError] = useState('')
  const [report, setReport] = useState(null)
  const [publishImported, setPublishImported] = useState(false)
  const importLock = useRef(false)
  const fileInputRef = useRef(null)

  const summary = useMemo(() => ({
    total: rows.length,
    pending: rows.filter((row) => ['pending', 'looking'].includes(row.status)).length,
    review: rows.filter((row) => ['review', 'choice'].includes(row.status) && !row.approved).length,
    approved: rows.filter((row) => row.approved && !row.imported).length,
    notFound: rows.filter((row) => row.status === 'not-found').length,
    invalid: rows.filter((row) => row.status === 'invalid' || row.status === 'error').length,
    imported: rows.filter((row) => row.imported).length,
  }), [rows])

  const duplicateById = useMemo(() => new Map(rows.map((row) => [
    row.id,
    row.approved ? duplicateKind(row, rows, products, sets) : null,
  ])), [rows, products, sets])

  const importableRows = rows.filter((row) => row.approved && canApprove(row) && !row.imported && !duplicateById.get(row.id))
  const blockedApprovedCount = summary.approved - importableRows.length

  const loadInput = (text, name = '') => {
    setError('')
    setReport(null)
    try {
      const parsed = parseBulkCardLookupInput(text)
      const prepared = parsed.map((row, index) => makeLookupRow(row, index, categories, sets))
      setRows(prepared)
      setInputText(text)
      setFileName(name)
      setExpandedRow('')
      setLookupProgress({ complete: 0, total: 0 })
    } catch (loadError) {
      setError(loadError.message || 'Could not read the supplied card list.')
    }
  }

  const handleFile = async (file) => {
    if (!file) return
    setLoadingFile(true)
    setError('')
    try {
      const extension = file.name.toLowerCase().split('.').pop()
      if (!['csv', 'txt'].includes(extension)) {
        throw new Error('Please upload a CSV or TXT file. For Excel, use Save As → CSV.')
      }
      const text = await file.text()
      loadInput(text, file.name)
    } catch (fileError) {
      setError(fileError.message || 'The file could not be read.')
    } finally {
      setLoadingFile(false)
    }
  }

  const runOneLookup = async (row) => {
    if (!row.card_number || row.issue) return
    setRows((current) => updateRow(current, row.id, (item) => ({
      ...item, status: 'looking', lookupError: '', approved: false, manualVerified: false, reviewed: false,
    })))
    try {
      const results = await findCatalogueMatches(row.card_number)
      const matches = distinctMatches(results)
      const unique = findUniqueCatalogueMatch(matches, row.entered)
      setRows((current) => updateRow(current, row.id, (item) => {
        const base = { ...item, matches, lookupError: '', approved: false, manualVerified: false }
        if (unique) return applyCatalogueMatch(base, unique, sets)
        return {
          ...base,
          selectedMatchId: '',
          catalogueDetails: null,
          status: matches.length ? 'choice' : 'not-found',
        }
      }))
    } catch (lookupError) {
      setRows((current) => updateRow(current, row.id, (item) => ({
        ...item, status: 'error', lookupError: lookupError.message || 'Catalogue lookup failed.',
      })))
    }
  }

  const lookupAll = async () => {
    const pending = rows.filter((row) => row.card_number && !row.issue && !row.imported && ['pending', 'not-found', 'error'].includes(row.status))
    if (!pending.length) {
      setError('There are no valid card numbers waiting for lookup.')
      return
    }
    setLookupBusy(true)
    setError('')
    setLookupProgress({ complete: 0, total: pending.length })
    let nextIndex = 0
    let complete = 0
    const worker = async () => {
      while (nextIndex < pending.length) {
        const row = pending[nextIndex]
        nextIndex += 1
        await runOneLookup(row)
        complete += 1
        setLookupProgress({ complete, total: pending.length })
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(LOOKUP_CONCURRENCY, pending.length) }, worker))
    } finally {
      setLookupBusy(false)
    }
  }

  const updateDetail = (rowId, field, value) => {
    setRows((current) => updateRow(current, rowId, (row) => ({
      ...row,
      details: { ...row.details, [field]: value },
      editedFields: row.editedFields.includes(field) ? row.editedFields : [...row.editedFields, field],
      approved: false,
      manualVerified: false,
    })))
  }

  const chooseMatch = (rowId, match) => {
    setRows((current) => updateRow(current, rowId, (row) => applyCatalogueMatch(row, match, sets)))
  }

  const copyCatalogueValue = (rowId, field, value) => {
    // This value came from the currently selected printing, not a manual
    // override. Let it refresh if the admin later chooses another printing.
    setRows((current) => updateRow(current, rowId, (row) => ({
      ...row,
      details: { ...row.details, [field]: value },
      approved: false,
      manualVerified: false,
    })))
  }

  const approveRow = (rowId, manual = false) => {
    const selected = rows.find((row) => row.id === rowId)
    if (selected && duplicateKind(selected, rows, products, sets)) {
      setError(`This card (${selected.card_number}) appears to be a duplicate in inventory or this batch. Resolve the duplicate before approving it.`)
      return
    }
    setRows((current) => updateRow(current, rowId, (row) => {
      const next = { ...row, manualVerified: manual || row.manualVerified }
      return canApprove(next) ? { ...next, approved: true } : next
    }))
  }

  const approveEligible = () => {
    setRows((current) => current.map((row) =>
      canApprove(row) && !duplicateKind(row, current, products, sets) ? { ...row, approved: true } : row,
    ))
  }

  const removeRow = (rowId) => {
    setRows((current) => current.filter((row) => row.id !== rowId))
    if (expandedRow === rowId) setExpandedRow('')
  }

  const importApproved = async () => {
    if (!supabase || !user) {
      setError('Administrator sign-in is required to create inventory records.')
      return
    }
    if (!importableRows.length) {
      setError('There are no approved, non-duplicate cards ready to import.')
      return
    }
    if (importLock.current) return
    importLock.current = true
    setImportBusy(true)
    setError('')
    setReport(null)
    try {
      const schemaCheck = await supabase
        .from('products')
        .select(EXTENDED_CARD_COLUMNS.join(','))
        .limit(0)
      if (schemaCheck.error) {
        throw new Error('The card-detail columns are unavailable. No cards were imported: ' + schemaCheck.error.message)
      }

      const existingRows = []
      let offset = 0
      const pageSize = 1000
      while (true) {
        const existing = await supabase
          .from('products')
          .select('id,card_number,set_id,variant_label,language,catalogue_match_id,catalogue_printing_key')
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1)
        if (existing.error) throw new Error('Could not refresh inventory duplicate checks: ' + existing.error.message)
        existingRows.push(...(existing.data || []))
        if (!existing.data || existing.data.length < pageSize) break
        offset += pageSize
      }

      const currentInventory = existingRows.map((product) => ({
        card_number: product.card_number,
        set_code: sets.find((set) => String(set.id) === String(product.set_id))?.code || '',
        variant_label: product.variant_label || '',
        language: product.language || '',
        catalogue_match_id: product.catalogue_match_id || '',
        catalogue_printing_key: product.catalogue_printing_key || '',
      }))
      const importReport = { imported: 0, skipped: 0, failures: [] }
      const importedIds = []
      for (const row of importableRows) {
        const identity = importIdentity(row)
        if (currentInventory.some((existing) => isBulkImportDuplicate(existing, identity))) {
          importReport.skipped += 1
          continue
        }
        const details = row.details
        const selectedSet = row.setId || resolveSetIdForCode(sets, details.set_code)
        const categoryId = row.categoryId || ''
        const form = {
          name: details.name || '',
          description: details.description || '',
          card_number: row.card_number,
          rarity: details.rarity || '',
          category_id: categoryId,
          price_gbp: row.price_gbp === '' ? '0' : row.price_gbp,
          stock_quantity: row.stock_quantity === '' ? '1' : row.stock_quantity,
          condition: row.condition || 'Near Mint',
          featured: false,
          color: details.color || '',
          power: details.power === '' ? '' : String(details.power),
          cost: details.cost === '' ? '' : String(details.cost),
          card_type: details.card_type || '',
          effect_text: details.effect_text || '',
          language: details.language || '',
          classification: details.classification || '',
          variant_label: details.variant_label || '',
          counter: details.counter === '' ? '' : String(details.counter),
          trigger_text: details.trigger_text || '',
          attributes: details.attributes || '',
          catalogue_match_id: details.catalogue_match_id || '',
          catalogue_printing_key: details.catalogue_printing_key || '',
          catalogue_reference_image_url: details.catalogue_reference_image_url || '',
          catalogue_reference_image_source: details.catalogue_reference_image_source || '',
        }
        const payload = buildNewProductPayload(form, selectedSet, true)
        payload.status = publishImported ? PRODUCT_STATUS.PUBLIC : PRODUCT_STATUS.PRIVATE
        const insert = await supabase.from('products').insert(payload)
        if (insert.error) {
          importReport.failures.push({ cardNumber: row.card_number, error: insert.error.message })
        } else {
          importReport.imported += 1
          importedIds.push(row.id)
          currentInventory.push(identity)
        }
      }
      setRows((current) => current.map((row) => importedIds.includes(row.id)
        ? { ...row, imported: true, approved: false, status: 'imported' }
        : row))
      setReport(importReport)
      if (importReport.imported) onSaved()
    } catch (importError) {
      setError(importError.message || 'Bulk card import failed.')
    } finally {
      importLock.current = false
      setImportBusy(false)
    }
  }

  const getCurrentMatch = (row) => row.matches.find((match) => match.id === row.selectedMatchId) || null

  return (
    <section className="admin-view bulk-card-lookup-view">
      <div className="admin-view-heading">
        <div>
          <p className="eyebrow">CARD MANAGEMENT · BATCH TOOL</p>
          <h2>Bulk card lookup &amp; verification.</h2>
          <p className="bulk-card-lookup-intro">Prepare a whole list of card numbers using the archive's existing catalogue. Nothing enters inventory until you approve it and press the final import button.</p>
        </div>
      </div>

      <div className="bulk-card-lookup-upload">
        <div className="bulk-card-lookup-upload__heading">
          <div><p className="eyebrow">01 · CARD NUMBER LIST</p><h3>Start with your card numbers.</h3></div>
          <span><FileSpreadsheet size={16}/> CSV or TXT</span>
        </div>
        <textarea
          rows={6}
          value={inputText}
          onChange={(event) => setInputText(event.target.value)}
          placeholder={'Paste one card number per line, or separate with commas.\nOP15-110\nOP15-111\nEB05-025'}
          aria-label="Paste card numbers or CSV content"
        />
        <div className="bulk-card-lookup-upload__actions">
          <label className="button button--outline bulk-card-lookup-file">
            <Upload size={15}/> {loadingFile ? 'Reading file…' : 'Upload CSV / TXT'}
            <input ref={fileInputRef} type="file" accept=".csv,.txt,text/csv,text/plain" disabled={loadingFile} onChange={(event) => handleFile(event.target.files?.[0])}/>
          </label>
          <button className="button button--gold" type="button" disabled={!inputText.trim()} onClick={() => loadInput(inputText)}>
            <ListChecks size={15}/> Prepare card list
          </button>
          <button className="button button--outline" type="button" disabled={!rows.length && !inputText} onClick={() => { setRows([]); setInputText(''); setFileName(''); setReport(null); setError(''); setExpandedRow('') }}>
            Clear list
          </button>
        </div>
        {fileName && <p className="admin-muted"><FileSpreadsheet size={14}/> {fileName} · {rows.length} entries prepared</p>}
        <p className="admin-muted">A headed CSV can also include existing card information (name, set, rarity, language, power, cost, effects, price and quantity). Those values are retained and compared with the catalogue.</p>
      </div>

      {error && <div className="error-notice"><AlertCircle size={15}/><span>{error}</span></div>}

      {rows.length > 0 && <>
        <div className="bulk-card-lookup-summary">
          <div><strong>{summary.total}</strong><span>Card rows</span></div>
          <div><strong>{summary.review}</strong><span>Needs review</span></div>
          <div><strong>{summary.approved}</strong><span>Approved</span></div>
          <div><strong>{summary.notFound + summary.invalid}</strong><span>Not found / issues</span></div>
          <div><strong>{summary.imported}</strong><span>Imported</span></div>
        </div>

        <div className="bulk-card-lookup-toolbar">
          <div>
            <p className="eyebrow">02 · LOOK UP AND REVIEW</p>
            <h3>Check every printing before it enters inventory.</h3>
            <p className="admin-muted">The lookup can return more than one language, release set or variant for the same card number. Ambiguous rows wait for you to choose.</p>
          </div>
          <div className="bulk-card-lookup-toolbar__actions">
            <button className="button button--gold" type="button" disabled={lookupBusy || !rows.some((row) => row.status !== 'invalid' && !row.imported && ['pending', 'not-found', 'error'].includes(row.status))} onClick={lookupAll}>
              {lookupBusy ? <LoaderCircle size={15} className="is-spinning"/> : <Search size={15}/>}
              {lookupBusy ? `Looking up ${lookupProgress.complete}/${lookupProgress.total}…` : 'Look up all cards'}
            </button>
            <button className="button button--outline" type="button" disabled={!rows.some(canApprove)} onClick={approveEligible}>
              <Check size={15}/> Approve eligible
            </button>
          </div>
        </div>

        <div className="bulk-card-lookup-list">
          {rows.map((row) => {
            const duplicate = duplicateKind(row, rows, products, sets)
            const selectedMatch = getCurrentMatch(row)
            const comparison = row.catalogueDetails
              ? compareBulkCardLookupFields(row.entered, row.catalogueDetails)
              : []
            const expandable = expandedRow === row.id
            return (
              <article className={`bulk-card-lookup-row ${row.approved ? 'is-approved' : ''} ${row.imported ? 'is-imported' : ''}`} key={row.id}>
                <div className="bulk-card-lookup-row__top">
                  <div className="bulk-card-lookup-row__number">
                    <span className="eyebrow">ROW {row.inputRow}</span>
                    <strong>{row.card_number || row.raw_card_number || 'Missing card number'}</strong>
                    <span>{row.details.name || row.entered.name || (row.status === 'looking' ? 'Searching catalogue…' : 'Card name not confirmed')}</span>
                  </div>
                  <div className="bulk-card-lookup-row__status">
                    <span className={`bulk-card-lookup-status status-${duplicate ? 'warning' : row.imported || row.approved ? 'success' : row.status === 'error' || row.status === 'invalid' || row.status === 'not-found' ? 'danger' : 'neutral'}`}>
                      {statusLabel(row, duplicate)}
                    </span>
                    {row.matches.length > 0 && <small>{row.matches.length} printing option(s)</small>}
                  </div>
                  <div className="bulk-card-lookup-row__actions">
                    <button className="button button--outline" type="button" disabled={!row.card_number || row.issue || lookupBusy || row.imported} onClick={() => runOneLookup(row)}>
                      <Search size={14}/> Lookup
                    </button>
                    <button className="button button--outline" type="button" disabled={row.imported} onClick={() => {
                      setExpandedRow(expandable ? '' : row.id)
                      if (!expandable) setRows((current) => updateRow(current, row.id, (item) => ({ ...item, reviewed: true })))
                    }}>
                      {expandable ? 'Close review' : 'Review'} <ChevronDown size={14}/>
                    </button>
                    <button className="button button--outline bulk-card-lookup-remove" type="button" disabled={row.imported} aria-label={`Remove ${row.card_number || 'invalid row'}`} onClick={() => removeRow(row.id)}>
                      <Trash2 size={14}/>
                    </button>
                  </div>
                </div>

                {row.issue && <p className="form-error">{row.issue}</p>}
                {row.lookupError && <p className="form-error">{row.lookupError}</p>}

                {expandable && <div className="bulk-card-lookup-review">
                  {row.matches.length > 0 && !row.selectedMatchId && <>
                    <div><p className="eyebrow">CHOOSE THE EXACT PRINTING</p><p className="admin-muted">Select the card that matches the physical copy. Language, release set and variant are separate printing details.</p></div>
                    <div className="bulk-card-lookup-candidates">
                      {row.matches.map((match) => (
                        <CatalogueMatchCard
                          key={match.id}
                          match={match}
                          compact
                          useLabel="Choose this printing"
                          onUseDetails={() => chooseMatch(row.id, match)}
                        />
                      ))}
                    </div>
                  </>}

                  {selectedMatch && <div className="bulk-card-lookup-selected">
                    <div>
                      <p className="eyebrow">SELECTED CATALOGUE PRINTING</p>
                      <strong>{selectedMatch.name} · {selectedMatch.cardNumber}</strong>
                      <span>{[selectedMatch.language, selectedMatch.setName || selectedMatch.setCode, selectedMatch.rarity, selectedMatch.variant || 'Base'].filter(Boolean).join(' · ')}</span>
                      <small>Reference source: {selectedMatch.source || selectedMatch.imageSource || 'Not supplied'}</small>
                    </div>
                    {selectedMatch.imageUrl
                      ? <img src={selectedMatch.imageUrl} alt={`Catalogue reference for ${selectedMatch.cardNumber}`} loading="lazy"/>
                      : <div className="bulk-card-lookup-no-image">No reference image</div>}
                    {row.matches.length > 1 && <button className="text-button" type="button" onClick={() => setRows((current) => updateRow(current, row.id, (item) => ({ ...item, selectedMatchId: '', catalogueDetails: null, manualVerified: false, approved: false, status: 'choice' })))}>Choose another printing</button>}
                  </div>}

                  {row.catalogueDetails && <div className="bulk-card-lookup-comparison">
                    <div className="bulk-card-lookup-comparison__heading">
                      <div><p className="eyebrow">03 · FIELD-BY-FIELD CHECK</p><h4>Compare uploaded information with the catalogue.</h4></div>
                      <span>{comparison.filter((item) => item.status === 'different').length} difference(s)</span>
                    </div>
                    <div className="bulk-card-lookup-comparison__table-wrap">
                      <table className="bulk-card-lookup-comparison__table">
                        <thead><tr><th>Field</th><th>Uploaded</th><th>Catalogue</th><th>Final value to save</th><th>Check</th></tr></thead>
                        <tbody>
                          {comparison.map((item) => (
                            <tr key={item.key} className={`comparison-${item.status}`}>
                              <td>{item.label}</td>
                              <td>{item.uploaded || '—'}</td>
                              <td>{item.found || '—'}</td>
                              <td>
                                <input
                                  aria-label={`Final ${item.label} for ${row.card_number}`}
                                  value={String(row.details[item.key] ?? '')}
                                  disabled={row.imported}
                                  onChange={(event) => updateDetail(row.id, item.key, event.target.value)}
                                />
                                {item.found && item.found !== String(row.details[item.key] ?? '') && <button className="text-button" type="button" onClick={() => copyCatalogueValue(row.id, item.key, item.found)}>Use catalogue</button>}
                              </td>
                              <td><span className={`bulk-card-lookup-field-status field-${item.status}`}>{item.status === 'match' ? 'Matches' : item.status === 'different' ? 'Different' : item.status === 'catalogue-only' ? 'Catalogue only' : item.status === 'not-in-catalogue' ? 'Not listed' : 'Not supplied'}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>}

                  {!row.catalogueDetails && <div className="bulk-card-lookup-manual">
                    <p className="eyebrow">MANUAL REVIEW</p>
                    <p>No detailed catalogue printing has been selected. Enter or confirm the card details yourself, then explicitly mark this row as manually checked.</p>
                    <div className="bulk-card-lookup-manual__fields">
                      {BULK_CARD_REVIEW_FIELDS.map((field) => (
                        <label className="form-field" key={field.key}>
                          <span>{field.label}{field.key === 'name' ? ' *' : ''}</span>
                          <input
                            value={String(row.details[field.key] ?? '')}
                            onChange={(event) => updateDetail(row.id, field.key, event.target.value)}
                          />
                        </label>
                      ))}
                    </div>
                  </div>}

                  <div className="bulk-card-lookup-inventory-fields">
                    <div><p className="eyebrow">INVENTORY DETAILS</p><p className="admin-muted">These values are not guessed by the card catalogue. Set them before importing. A blank price is saved as £0 and stays private.</p></div>
                    <label className="form-field"><span>Exact site set</span>
                      <select value={row.setId} disabled={row.imported} onChange={(event) => {
                        const chosen = sets.find((set) => String(set.id) === String(event.target.value))
                        setRows((current) => updateRow(current, row.id, (item) => ({
                          ...item, setId: event.target.value, details: { ...item.details, set_code: chosen?.code || '' },
                          editedFields: item.editedFields.includes('set_code') ? item.editedFields : [...item.editedFields, 'set_code'],
                          approved: false, manualVerified: false,
                        })))
                      }}>
                        <option value="">Choose from Collections and Sets</option>
                        {sets.map((set) => <option key={set.id} value={set.id}>{set.name}{set.code ? ` · ${set.code}` : ''}</option>)}
                      </select>
                    </label>
                    <label className="form-field"><span>Category</span>
                      <select value={row.categoryId} disabled={row.imported} onChange={(event) => setRows((current) => updateRow(current, row.id, (item) => ({ ...item, categoryId: event.target.value, approved: false })))}>
                        <option value="">Choose category</option>
                        {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                      </select>
                    </label>
                    <label className="form-field"><span>Selling price · GBP</span><input type="number" min="0" step="0.01" value={row.price_gbp} disabled={row.imported} placeholder="0.00" onChange={(event) => setRows((current) => updateRow(current, row.id, (item) => ({ ...item, price_gbp: event.target.value, approved: false })))}/></label>
                    <label className="form-field"><span>Quantity</span><input type="number" min="0" step="1" value={row.stock_quantity} disabled={row.imported} onChange={(event) => setRows((current) => updateRow(current, row.id, (item) => ({ ...item, stock_quantity: event.target.value, approved: false })))}/></label>
                    <label className="form-field"><span>Condition</span><select value={row.condition} disabled={row.imported} onChange={(event) => setRows((current) => updateRow(current, row.id, (item) => ({ ...item, condition: event.target.value, approved: false })))}>
                      {['Near Mint', 'Lightly Played', 'Moderately Played', 'Heavily Played', 'Damaged'].map((condition) => <option key={condition} value={condition}>{condition}</option>)}
                    </select></label>
                  </div>

                  {row.details.catalogue_reference_image_url && <p className="bulk-card-lookup-image-source">Catalogue reference image will be retained: {row.details.catalogue_reference_image_source || 'Source not listed'}</p>}

                  <div className="bulk-card-lookup-review__footer">
                    {row.catalogueDetails && !row.matches.find((match) => match.id === row.selectedMatchId)?.officialImageOnly
                      ? <button className="button button--outline" type="button" disabled={row.imported || !canApprove(row) || Boolean(duplicate)} onClick={() => approveRow(row.id)}>Approve this card</button>
                      : <button className="button button--outline" type="button" disabled={row.imported || !canApprove({ ...row, manualVerified: true }) || Boolean(duplicate)} onClick={() => approveRow(row.id, true)}>Mark manually verified</button>}
                    {row.approved && <span className="bulk-card-lookup-approved"><Check size={14}/> Approved for import</span>}
                    {!row.details.name.trim() && <small>Card name is required before approval.</small>}
                    {row.price_gbp !== '' && (!Number.isFinite(Number(row.price_gbp)) || Number(row.price_gbp) < 0) && <small className="form-error">Enter a valid non-negative selling price.</small>}
                    {row.stock_quantity !== '' && (!Number.isInteger(Number(row.stock_quantity)) || Number(row.stock_quantity) < 0) && <small className="form-error">Quantity must be a whole number of zero or more.</small>}
                  </div>
                </div>}
              </article>
            )
          })}
        </div>

        <div className="bulk-card-lookup-import">
          <div><p className="eyebrow">04 · CREATE INVENTORY RECORDS</p><h3>Import approved cards.</h3><p>Choose whether this approved batch stays private or is posted to the public Archive after import.</p></div>
          <div className="bulk-card-lookup-import__summary">
            <strong>{importableRows.length}</strong><span>approved and ready</span>
            {blockedApprovedCount > 0 && <small>{blockedApprovedCount} approved row(s) blocked by duplicate checks.</small>}
          </div>
          {importableRows.length > 0 && (
            <ArchivePublicationControl
              checked={publishImported}
              onChange={setPublishImported}
              disabled={importBusy || lookupBusy}
              label="Post approved cards straight to the public Archive"
              description={`If confirmed, all ${importableRows.length} approved cards that import successfully will be visible to customers.`}
              confirmTitle={`Post all ${importableRows.length} approved cards to the public Archive?`}
              confirmDescription="Every card in this approved batch that imports successfully will be made active and visible to customers. You can make individual cards private again from Products."
              confirmLabel="Yes, publish this batch"
            />
          )}
          <button className="button button--gold" type="button" disabled={importBusy || lookupBusy || !importableRows.length} onClick={importApproved}>
            {importBusy ? 'Importing cards…' : `Import ${importableRows.length} approved card(s)`}
          </button>
          {summary.approved === 0 && <small>Approve cards individually or use “Approve eligible” after reviewing the lookup results.</small>}
        </div>
      </>}

      {report && <div className="success-notice"><Check size={15}/><span>Batch import finished: {report.imported} imported, {report.skipped} skipped as duplicates, {report.failures.length} failed.</span></div>}
      {report?.failures?.length > 0 && <div className="error-notice"><AlertCircle size={15}/><span>{report.failures.map((failure) => `${failure.cardNumber}: ${failure.error}`).join(' · ')}</span></div>}
      <div className="bulk-card-lookup-footnote"><CircleHelp size={15}/><span>Catalogue information and images are reference data, not proof of the physical card's condition or exact finish. Check the card in hand before approval. No database changes happen during lookup or comparison.</span></div>
    </section>
  )
}
