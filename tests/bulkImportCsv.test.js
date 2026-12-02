import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCsv, isBulkImportDuplicate, validateBulkImportNumericFields, validateBulkImportRequiredFields } from '../src/admin/bulkImportCsv.js'

test('maps standard and extended card columns from the import CSV', () => {
  const rows = parseCsv(`Card Name,Card Number,Set Code,Counter,Trigger Text,Attributes
Nami,OP01-016,OP01,1000,If trigger is met,Slash
`)
  assert.deepEqual(rows[0], {
    name: 'Nami', card_number: 'OP01-016', set_code: 'OP01', rarity: '', variant_label: '',
    color: '', power: '', cost: '', card_type: '', classification: '', language: '',
    condition: '', price_gbp: '', stock_quantity: '', category_name: '', description: '',
    effect_text: '', counter: '1000', trigger_text: 'If trigger is met', attributes: 'Slash', _row: 2,
  })
})

test('handles quoted commas, doubled quotes, and multiline cells', () => {
  const rows = parseCsv(`name,description
"Monkey D. Luffy","Says ""I'm going to be King"", loudly"
Card,"First line
Second line"
`)
  assert.equal(rows[0].name, 'Monkey D. Luffy')
  assert.equal(rows[0].description, `Says "I'm going to be King", loudly`)
  assert.equal(rows[1].description, `First line
Second line`)
})

test('accepts CRLF rows and ignores empty trailing rows', () => {
  const rows = parseCsv(['name,card_number', 'Zoro,OP01-001', '', ''].join('\r\n'))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].card_number, 'OP01-001')
})

test('rejects unmatched quotes, duplicate headers, and trailing text after quotes', () => {
  assert.throws(() => parseCsv('name,description\nLuffy,"unfinished'), /unmatched quote/i)
  assert.throws(() => parseCsv('name,name\nLuffy,Monkey'), /duplicate column headers/i)
  assert.throws(() => parseCsv('name,description\nLuffy,"quoted"trailing'), /text after a closing quote/i)
})

test('requires a header and at least one data row', () => {
  assert.throws(() => parseCsv('name,card_number\n'), /header row and at least one card row/i)
})

test('rejects unquoted commas or unexpected extra CSV values instead of silently shifting card fields', () => {
  assert.throws(
    () => parseCsv('name,card_number,price_gbp\nBlack Vortex,OP09-097,foil,2.46'),
    /more values than the header row/i,
  )
  assert.equal(parseCsv('name,card_number\nLuffy,OP01-001,\n')[0].card_number, 'OP01-001')
})

test('duplicate identity normalizes set codes and detects same-language printing', () => {
  assert.equal(isBulkImportDuplicate(
    { card_number: 'OP01-016', set_code: 'OP01', variant_label: 'Normal', language: 'English' },
    { card_number: 'OP01-016', set_code: 'OP-01', variant_label: 'normal', language: 'EN' },
  ), true)
})

test('different languages and variants are not exact bulk-import duplicates', () => {
  const existing = { card_number: 'EB04-005', set_code: 'EB04', variant_label: 'Parallel', language: 'Japanese' }
  assert.equal(isBulkImportDuplicate(existing, { ...existing, language: 'English' }), false)
  assert.equal(isBulkImportDuplicate(existing, { ...existing, variant_label: 'Normal' }), false)
})

test('numeric card fields allow dash placeholders and zero but reject invalid values', () => {
  assert.deepEqual(validateBulkImportNumericFields({ price_gbp: '0', stock_quantity: '0', power: '0', cost: '-', counter: '-' }), [])
  assert.deepEqual(validateBulkImportNumericFields({ price_gbp: '1.25', stock_quantity: '2', power: '5000', cost: '4', counter: '1000' }), [])
  assert.deepEqual(validateBulkImportNumericFields({ price_gbp: '-1', stock_quantity: '1.5', power: 'five', cost: '-2', counter: '1.5' }), ['Invalid price', 'Invalid quantity', 'Invalid power', 'Invalid cost', 'Invalid counter'])
})

test('blank, base, and Normal variant labels normalize to the same identity', () => {
  assert.equal(isBulkImportDuplicate(
    { card_number: 'OP01-016', set_code: 'OP01', variant_label: '', language: 'EN' },
    { card_number: 'OP01-016', set_code: 'OP01', variant_label: 'Normal', language: 'English' },
  ), true)
})

test('ignores leading blank lines before CSV header', () => {
  const rows = parseCsv('\n\nname,card_number\nLuffy,OP01-001\n')
  assert.equal(rows[0].name, 'Luffy')
})


test('stable catalogue printing keys distinguish same-label printings', () => {
  const existing = {
    card_number: 'OP17-062', set_code: 'OP17', variant_label: 'Foil',
    language: 'English', catalogue_printing_key: 'kaido-foil-a',
  }
  assert.equal(isBulkImportDuplicate(existing, {
    ...existing, catalogue_printing_key: 'kaido-foil-b',
  }), false)
  assert.equal(isBulkImportDuplicate(existing, {
    ...existing, catalogue_printing_key: 'kaido-foil-a',
  }), true)
})


test('prefers catalogue values while preserving zero and retaining CSV fallback for blanks', async () => {
  const { preferCatalogueValue } = await import('../src/admin/bulkImportCsv.js')
  assert.equal(preferCatalogueValue(0, '7'), 0)
  assert.equal(preferCatalogueValue('0', '7'), '0')
  assert.equal(preferCatalogueValue('', '7'), '7')
  assert.equal(preferCatalogueValue(null, '7'), '7')
})


test('recognizes zero-valued card details as extended schema fields', async () => {
  const { hasExtendedCardValues } = await import('../src/admin/bulkImportCsv.js')
  assert.equal(hasExtendedCardValues([0]), true)
  assert.equal(hasExtendedCardValues(['0']), true)
  assert.equal(hasExtendedCardValues(['', null, undefined]), false)
})

test('builds a clean CSV template with the supported import headers', async () => {
  const { BULK_IMPORT_TEMPLATE_HEADERS, buildBulkImportTemplateCsv } = await import('../src/admin/bulkImportCsv.js')
  const template = buildBulkImportTemplateCsv()
  assert.equal(template, `${BULK_IMPORT_TEMPLATE_HEADERS.join(',')}\n`)
  assert.equal(template.includes('preferCatalogueValue'), false)
  assert.equal(BULK_IMPORT_TEMPLATE_HEADERS.includes('catalogue_printing_key'), false)
  assert.equal(BULK_IMPORT_TEMPLATE_HEADERS.at(-1), 'attributes')
})


test('requires explicit price, quantity, condition and language before bulk import', () => {
  assert.deepEqual(validateBulkImportRequiredFields({
    price_gbp: '', stock_quantity: '', condition: '', language: '',
  }), ['Selling price missing', 'Quantity missing', 'Condition missing', 'Language missing'])
  assert.deepEqual(validateBulkImportRequiredFields({
    price_gbp: '0', stock_quantity: '0', condition: 'Near Mint', language: 'Japanese',
  }), [])
  assert.deepEqual(validateBulkImportRequiredFields({
    price_gbp: '1.77', stock_quantity: '2', condition: 'Near Mint', language: 'Japanese',
  }), [])
})


test('keeps named DON!! stock without a corroborated index in manual review', () => {
  const existing = {
    name: 'DON!! Card (Jinbe)', card_number: '', set_code: 'PRB-02',
    variant_label: 'Gold', language: 'Japanese',
  }
  const candidate = {
    name: 'DON!! Card (Jinbe) (Gold)', card_number: '', set_code: 'PRB-02',
    variant_label: 'DON!! index #13', language: 'JP',
  }
  // The existing row has no DON index, so it cannot safely distinguish #13 from another index.
  assert.equal(isBulkImportDuplicate(existing, candidate), false)
})

test('keeps different DON!! indexes, finishes, sets and languages distinct', () => {
  const existing = {
    name: 'DON!! Card (Jinbe) (Gold)', card_number: '', set_code: 'PRB-02',
    variant_label: 'DON!! index #13', language: 'Japanese',
  }
  assert.equal(isBulkImportDuplicate(existing, { ...existing, variant_label: 'DON!! index #14' }), false)
  // A legacy named DON!! record has no index: do not infer that it is index #14
  // merely because the artwork name and finish happen to match.
  const legacyGold = { name: 'DON!! Card (Jinbe)', card_number: '', set_code: 'PRB-02', variant_label: 'Gold', language: 'Japanese' }
  assert.equal(isBulkImportDuplicate(legacyGold, { ...existing, variant_label: 'DON!! index #14' }), false)
  assert.equal(isBulkImportDuplicate(existing, { ...existing, name: 'DON!! Card (Jinbe) (Foil)', variant_label: 'DON!! index #13' }), false)
  assert.equal(isBulkImportDuplicate(existing, { ...existing, set_code: 'OP-17' }), false)
  assert.equal(isBulkImportDuplicate(existing, { ...existing, language: 'English' }), false)
})

test('matches a named legacy DON!! product only when its name, finish, set and language agree', () => {
  const existing = {
    name: 'DON!! Card (Jinbe)', card_number: '', set_code: 'PRB-02',
    variant_label: 'Gold', language: 'Japanese',
  }
  const candidate = {
    name: 'DON!! Card (Jinbe) (Gold)', card_number: '', set_code: 'PRB-02',
    variant_label: 'Gold', language: 'JP',
  }
  assert.equal(isBulkImportDuplicate(existing, candidate), true)
  assert.equal(isBulkImportDuplicate(existing, { ...candidate, name: 'DON!! Card (Luffy)' }), false)
})

test('does not auto-match generic unnumbered DON!! placeholders', () => {
  const existing = {
    name: 'DON!! Card', card_number: '', set_code: 'EB-04',
    variant_label: 'DON!! unnumbered', language: 'Japanese',
  }
  assert.equal(isBulkImportDuplicate(existing, { ...existing }), false)
})


test('recognizes Parallel Foil as one compound DON!! finish', () => {
  const existing = {
    name: 'DON!! Card (Luffy)', card_number: '', set_code: 'PRB-02',
    variant_label: 'DON!! index #01 Parallel Foil', language: 'Japanese',
  }
  const candidate = {
    name: 'DON!! Card (Luffy)', card_number: '', set_code: 'PRB-02',
    variant_label: 'DON!! index #01 Parallel Foil', language: 'JP',
  }
  assert.equal(isBulkImportDuplicate(existing, candidate), true)
})

test('rejects DON!! records when name and variant metadata conflict on finish', () => {
  const existing = {
    name: 'DON!! Card (Jinbe) (Gold)', card_number: '', set_code: 'PRB-02',
    variant_label: 'DON!! index #13 Foil', language: 'Japanese',
  }
  const candidate = {
    name: 'DON!! Card (Jinbe) (Gold)', card_number: '', set_code: 'PRB-02',
    variant_label: 'DON!! index #13 Gold', language: 'JP',
  }
  assert.equal(isBulkImportDuplicate(existing, candidate), false)
})

test('reads an explicit DON!! index from the product name when variant metadata is absent', () => {
  const existing = {
    name: 'DON!! Card (Jinbe) — Index #13', card_number: '', set_code: 'PRB-02',
    variant_label: 'Gold', language: 'Japanese',
  }
  const candidate = {
    name: 'DON!! Card (Jinbe) — Index #13', card_number: '', set_code: 'PRB-02',
    variant_label: 'Gold', language: 'JP',
  }
  assert.equal(isBulkImportDuplicate(existing, candidate), true)
  assert.equal(isBulkImportDuplicate(existing, { ...candidate, name: 'DON!! Card (Jinbe) — Index #14' }), false)
})
