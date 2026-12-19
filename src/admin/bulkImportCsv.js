const aliases = {
  name: ['name','card name','card name / character','character'], card_number: ['card_number','card number','number'],
  set_code: ['set_code','set code','set'], rarity: ['rarity'], variant_label: ['variant_label','variant label','variant'],
  color: ['color','colour'], power: ['power'], cost: ['cost'], card_type: ['card_type','card type','type'],
  classification: ['classification'], language: ['language'], condition: ['condition'],
  price_gbp: ['price_gbp','price','selling price','selling price gbp'], stock_quantity: ['stock_quantity','quantity','stock','qty'],
  category_name: ['category_name','category'], description: ['description'], effect_text: ['effect_text','effect','card effect'],
  counter: ['counter'], trigger_text: ['trigger_text','trigger text','trigger'], attributes: ['attributes','attribute'],
}


const normalizeImportIdentity = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
const normalizeImportVariant = (value) => {
  const variant = normalizeImportIdentity(value)
  return ['','normal','base','regular'].includes(variant) ? 'normal' : variant
}
const normalizeImportLanguage = (value) => {
  const language = String(value || '').trim().toLowerCase()
  if (['en', 'eng', 'english'].includes(language)) return 'en'
  if (['jp', 'ja', 'jpn', 'japanese'].includes(language)) return 'jp'
  if (['kr', 'ko', 'korean'].includes(language)) return 'kr'
  if (['zh', 'cn', 'chinese'].includes(language)) return 'zh'
  return language
}

const getDonIndex = (row) => (String(row?.name || '') + ' ' + String(row?.variant_label || '')).match(/don\s*!!?\s*index\s*#?\s*(\d+)/i)?.[1] || ''
const isDonRow = (row) => /don\s*!!/i.test(String(row?.name || '') + ' ' + String(row?.variant_label || ''))
const normalizeDonName = (value) => normalizeImportIdentity(String(value || '')
  .replace(/don\s*!!/gi, '')
  .replace(/\bcard\b/gi, '')
  .replace(/\b(gold|foil|parallel|normal|base)\b/gi, ''))
const getDonFinishes = (row) => {
  const values = (String(row?.name || '') + ' ' + String(row?.variant_label || '')).match(/\\b(gold|foil|parallel|normal|base)\\b/gi) || []
  const finishes = new Set(values.map((value) => ['normal', 'base'].includes(value.toLowerCase()) ? 'normal' : normalizeImportIdentity(value)))
  // "Parallel Foil" is one compound printing label, not two conflicting finishes.
  if (finishes.has('parallel') && finishes.has('foil')) {
    finishes.delete('parallel')
    finishes.delete('foil')
    finishes.add('parallelfoil')
  }
  return [...finishes]
}

export function isBulkImportDuplicate(existing, candidate) {
  const cardNumber = normalizeImportIdentity(existing?.card_number)
  const candidateNumber = normalizeImportIdentity(candidate?.card_number)
  const existingLanguage = normalizeImportLanguage(existing?.language)
  const candidateLanguage = normalizeImportLanguage(candidate?.language)
  const sameLanguage = !existingLanguage || !candidateLanguage || existingLanguage === candidateLanguage

  // DON!! entries may have no conventional collector number. Match only when
  // their set and named artwork/finish are corroborated; never invent a card number.
  if (!cardNumber && !candidateNumber) {
    if (!isDonRow(existing) || !isDonRow(candidate)) return false
    if (normalizeImportIdentity(existing?.set_code) !== normalizeImportIdentity(candidate?.set_code)) return false
    const existingIndex = getDonIndex(existing)
    const candidateIndex = getDonIndex(candidate)
    if (existingIndex || candidateIndex) {
      if (!existingIndex || !candidateIndex || existingIndex !== candidateIndex || !sameLanguage) return false
      const existingName = normalizeDonName(existing?.name)
      const candidateName = normalizeDonName(candidate?.name)
      const existingFinishes = getDonFinishes(existing)
      const candidateFinishes = getDonFinishes(candidate)
      const existingFinishConflict = existingFinishes.length > 1
      const candidateFinishConflict = candidateFinishes.length > 1
      const namesAgree = (!existingName && !candidateName) || (Boolean(existingName) && existingName === candidateName)
      const finishesAgree = !existingFinishConflict && !candidateFinishConflict && (!existingFinishes.length || !candidateFinishes.length || existingFinishes[0] === candidateFinishes[0])
      return namesAgree && finishesAgree
    }
    const existingName = normalizeDonName(existing?.name)
    const candidateName = normalizeDonName(candidate?.name)
    const existingFinishes = getDonFinishes(existing)
    const candidateFinishes = getDonFinishes(candidate)
    // Generic unnumbered DON!! placeholders remain manual-review items.
    if (!existingName || !candidateName || existingName === 'don' || candidateName === 'don') return false
    return existingName === candidateName && existingFinishes.length <= 1 && candidateFinishes.length <= 1 && (!existingFinishes.length || !candidateFinishes.length || existingFinishes[0] === candidateFinishes[0]) && sameLanguage
  }
  if (!cardNumber || cardNumber !== candidateNumber) return false

  const existingPrintingKey = normalizeImportIdentity(existing?.catalogue_printing_key)
  const candidatePrintingKey = normalizeImportIdentity(candidate?.catalogue_printing_key)

  // Stable catalogue printing identity takes precedence over broad card/set
  // matching, so two distinct printings with the same display variant remain importable.
  if (existingPrintingKey && candidatePrintingKey) {
    if (existingPrintingKey !== candidatePrintingKey) return false
    return sameLanguage
  }

  const setCode = normalizeImportIdentity(existing?.set_code)
  const variant = normalizeImportVariant(existing?.variant_label)
  if (setCode !== normalizeImportIdentity(candidate?.set_code)) return false
  if (variant !== normalizeImportVariant(candidate?.variant_label)) return false
  return sameLanguage
}


export function validateBulkImportNumericFields(row = {}) {
  const issues = []
  if (row.price_gbp !== '' && (!Number.isFinite(Number(row.price_gbp)) || Number(row.price_gbp) < 0)) issues.push('Invalid price')
  if (row.stock_quantity !== '' && (!Number.isInteger(Number(row.stock_quantity)) || Number(row.stock_quantity) < 0)) issues.push('Invalid quantity')
  for (const [field, label] of [['power', 'power'], ['cost', 'cost'], ['counter', 'counter']]) {
    const value = String(row[field] ?? '').trim()
    if (value && value !== '-' && (!Number.isFinite(Number(value)) || Number(value) < 0 || !Number.isInteger(Number(value)))) issues.push('Invalid ' + label)
  }
  return issues
}


export function validateBulkImportRequiredFields(row = {}) {
  const issues = []
  if (!String(row.price_gbp ?? '').trim()) issues.push('Selling price missing')
  if (!String(row.stock_quantity ?? '').trim()) issues.push('Quantity missing')
  if (!String(row.condition ?? '').trim()) issues.push('Condition missing')
  if (!String(row.language ?? '').trim()) issues.push('Language missing')
  return issues
}

export function parseCsv(text) {
  const rows = []
  let row = [], cell = '', quoted = false, quoteClosed = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1 }
      else if (char === '"') { quoted = false; quoteClosed = true }
      else cell += char
    } else if (quoteClosed) {
      if (char === ',') { row.push(cell); cell = ''; quoteClosed = false }
      else if (char === '\n') { row.push(cell.replace(/\r$/, '')); if (row.some((value) => value.trim()) ) rows.push(row); row = []; cell = ''; quoteClosed = false }
      else if (char === '\r' || char.trim() === '') continue
      else throw new Error('CSV contains text after a closing quote. Check the file formatting and try again.')
    } else if (char === '"' && cell.trim() === '') {
      cell = ''
      quoted = true
    } else if (char === ',') { row.push(cell); cell = '' }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); if (row.some((value) => value.trim())) rows.push(row); row = []; cell = '' }
    else cell += char
  }
  if (quoted) throw new Error('CSV contains an unmatched quote. Check the file formatting and try again.')
  row.push(cell.replace(/\r$/, ''))
  if (row.some((value) => value.trim())) rows.push(row)
  if (rows.length < 2) throw new Error('CSV must contain a header row and at least one card row.')
  const headers = rows[0].map((value) => value.trim().toLowerCase())
  const duplicateHeaders = headers.filter((header, index) => header && headers.indexOf(header) !== index)
  if (duplicateHeaders.length) throw new Error('CSV contains duplicate column headers: ' + [...new Set(duplicateHeaders)].join(', '))
  return rows.slice(1).map((cells, index) => {
    if (cells.length > headers.length && cells.slice(headers.length).some((value) => String(value || '').trim())) {
      throw new Error('CSV row ' + (index + 2) + ' has more values than the header row. Check for an unquoted comma or an extra column.')
    }
    const source = Object.fromEntries(headers.map((header, column) => [header, (cells[column] || '').trim()]))
    const record = {}
    for (const [field, candidates] of Object.entries(aliases)) {
      const header = candidates.find((candidate) => candidate in source)
      record[field] = header ? source[header] : ''
    }
    record._row = index + 2
    return record
  })
}


export function preferCatalogueValue(value, fallback) {
  return value === undefined || value === null || value === '' ? fallback : value
}

export function hasExtendedCardValues(values = []) {
  return values.some((value) => value !== undefined && value !== null && String(value).trim() !== '')
}

export const BULK_IMPORT_TEMPLATE_HEADERS = ["name","card_number","set_code","rarity","variant_label","color","power","cost","card_type","classification","language","condition","price_gbp","stock_quantity","category_name","description","effect_text","counter","trigger_text","attributes"]

export function buildBulkImportTemplateCsv() {
  return `${BULK_IMPORT_TEMPLATE_HEADERS.join(',')}\n`
}
