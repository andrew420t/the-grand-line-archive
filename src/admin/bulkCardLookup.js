import { parseCsv } from './bulkImportCsv.js'

export const BULK_CARD_REVIEW_FIELDS = [
  { key: 'name', label: 'Card name', catalogueKey: 'name' },
  { key: 'card_number', label: 'Card number', catalogueKey: 'card_number' },
  { key: 'set_code', label: 'Release set', catalogueKey: 'set_code' },
  { key: 'rarity', label: 'Rarity', catalogueKey: 'rarity' },
  { key: 'variant_label', label: 'Printing / variant', catalogueKey: 'variant_label' },
  { key: 'language', label: 'Language', catalogueKey: 'language' },
  { key: 'color', label: 'Colour', catalogueKey: 'color' },
  { key: 'power', label: 'Power', catalogueKey: 'power' },
  { key: 'cost', label: 'Cost', catalogueKey: 'cost' },
  { key: 'card_type', label: 'Card type', catalogueKey: 'card_type' },
  { key: 'classification', label: 'Classification / traits', catalogueKey: 'classification' },
  { key: 'effect_text', label: 'Card effect', catalogueKey: 'effect_text' },
  { key: 'counter', label: 'Counter', catalogueKey: 'counter' },
  { key: 'trigger_text', label: 'Trigger', catalogueKey: 'trigger_text' },
  { key: 'attributes', label: 'Attributes', catalogueKey: 'attributes' },
]

const normalizeText = (value) => String(value ?? '').trim().toLocaleLowerCase().replace(/\s+/g, ' ')

export function normalizeBulkCardNumber(value) {
  const normalized = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[\s_]/g, '')
    .replace(/^(OP|EB|ST|PRB)-(\d{2})-/, '$1$2-')
    .replace(/-+/g, '-')
  return normalized.match(/^(?:(?:OP|EB|ST|PRB)\d{1,2}|P)-\d{3}/)?.[0] || ''
}

function looksLikeHeader(line) {
  const headers = String(line || '').split(',').map((value) => value.trim().toLowerCase())
  const known = new Set([
    'card number', 'card_number', 'card no', 'card no.', 'number', 'name',
    'card name', 'card name / character', 'character', 'set code', 'set_code',
    'rarity', 'language', 'price', 'price_gbp', 'quantity', 'stock_quantity',
  ])
  return headers.some((header) => known.has(header))
}

function normalizeInputRecord(record, index) {
  const rawNumber = String(record.card_number || '').trim()
  return {
    _row: Number(record._row) || index + 1,
    card_number: normalizeBulkCardNumber(rawNumber),
    raw_card_number: rawNumber,
    name: String(record.name || '').trim(),
    set_code: String(record.set_code || '').trim(),
    rarity: String(record.rarity || '').trim(),
    variant_label: String(record.variant_label || '').trim(),
    language: String(record.language || '').trim(),
    color: String(record.color || '').trim(),
    power: String(record.power || '').trim(),
    cost: String(record.cost || '').trim(),
    card_type: String(record.card_type || '').trim(),
    classification: String(record.classification || '').trim(),
    effect_text: String(record.effect_text || '').trim(),
    counter: String(record.counter || '').trim(),
    trigger_text: String(record.trigger_text || '').trim(),
    attributes: String(record.attributes || '').trim(),
    description: String(record.description || '').trim(),
    category_name: String(record.category_name || '').trim(),
    price_gbp: String(record.price_gbp ?? '').trim(),
    stock_quantity: String(record.stock_quantity ?? '').trim(),
    condition: String(record.condition || '').trim(),
    issue: rawNumber && !normalizeBulkCardNumber(rawNumber) ? 'Card number format not recognised' : '',
  }
}

/**
 * Accept a headed CSV with any fields supported by the existing inventory
 * importer, or a plain list of numbers separated by new lines, commas,
 * semicolons or tabs. Invalid entries remain visible for correction.
 */
export function parseBulkCardLookupInput(text) {
  const source = String(text || '').replace(/^\uFEFF/, '').trim()
  if (!source) throw new Error('Paste card numbers or choose a CSV / TXT file first.')

  const firstLine = source.split(/\r?\n/, 1)[0]
  let records
  if (looksLikeHeader(firstLine)) {
    records = parseCsv(source)
    if (!records.some((record) => String(record.card_number || '').trim())) {
      throw new Error('The CSV needs a Card Number column with at least one card number.')
    }
  } else {
    records = source.split(/[\r\n,;\t]+/)
      .map((value, index) => ({ card_number: value.trim(), _row: index + 1 }))
      .filter((record) => record.card_number)
  }

  const normalized = records.map(normalizeInputRecord)
  if (!normalized.length) throw new Error('No card numbers were found in the supplied list.')
  return normalized
}

function normalizedLanguage(value) {
  const language = normalizeText(value).replace(/[^a-z]/g, '')
  if (['en', 'eng', 'english'].includes(language)) return 'english'
  if (['jp', 'ja', 'jpn', 'japanese'].includes(language)) return 'japanese'
  if (['cn', 'zh', 'chinese'].includes(language)) return 'chinese'
  if (['kr', 'ko', 'korean'].includes(language)) return 'korean'
  return language
}

function normalizedSet(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, '')
}

function normalizedVariant(value) {
  const variant = normalizeText(value).replace(/[^a-z0-9]/g, '')
  return ['', 'base', 'normal', 'regular'].includes(variant) ? 'normal' : variant
}

function candidateIdentity(match) {
  return [
    match.languageCode || normalizedLanguage(match.language),
    match.printingKey || match.id,
    normalizedSet(match.setCode),
    normalizedVariant(match.variantLabel || match.variant),
  ].join('|')
}

/**
 * Preselect only when the uploaded information narrows the result to one
 * distinct, detailed printing. Otherwise the admin must choose the printing.
 */
export function findUniqueCatalogueMatch(matches = [], entered = {}) {
  let candidates = matches.filter((match) =>
    !match.officialImageOnly && String(match.name || '').trim() &&
    normalizeBulkCardNumber(match.cardNumber) === normalizeBulkCardNumber(entered.card_number),
  )
  if (!candidates.length) return null

  const narrow = (items, expected, getter, normalizer = normalizeText) => {
    if (!String(expected || '').trim()) return items
    const selected = items.filter((item) => normalizer(getter(item)) === normalizer(expected))
    return selected.length ? selected : items
  }
  candidates = narrow(candidates, entered.language, (match) => match.language, normalizedLanguage)
  candidates = narrow(candidates, entered.set_code, (match) => match.setCode, normalizedSet)
  candidates = narrow(candidates, entered.variant_label, (match) => match.variantLabel || match.variant, normalizedVariant)

  const distinct = new Map(candidates.map((match) => [candidateIdentity(match), match]))
  return distinct.size === 1 ? [...distinct.values()][0] : null
}

export function compareBulkCardLookupFields(entered = {}, catalogue = {}) {
  return BULK_CARD_REVIEW_FIELDS.map((field) => {
    const uploaded = String(entered[field.key] ?? '').trim()
    const found = String(catalogue[field.catalogueKey] ?? '').trim()
    let status = 'blank-upload'
    if (uploaded && found) {
      const left = field.key === 'card_number'
        ? normalizeBulkCardNumber(uploaded)
        : field.key === 'language'
          ? normalizedLanguage(uploaded)
          : field.key === 'set_code'
            ? normalizedSet(uploaded)
            : field.key === 'variant_label'
              ? normalizedVariant(uploaded)
              : normalizeText(uploaded)
      const right = field.key === 'card_number'
        ? normalizeBulkCardNumber(found)
        : field.key === 'language'
          ? normalizedLanguage(found)
          : field.key === 'set_code'
            ? normalizedSet(found)
            : field.key === 'variant_label'
              ? normalizedVariant(found)
              : normalizeText(found)
      status = left === right ? 'match' : 'different'
    } else if (uploaded && !found) {
      status = 'not-in-catalogue'
    } else if (!uploaded && found) {
      status = 'catalogue-only'
    }
    return { ...field, uploaded, found, status }
  })
}
