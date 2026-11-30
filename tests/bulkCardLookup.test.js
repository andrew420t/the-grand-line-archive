import assert from 'node:assert/strict'
import test from 'node:test'
import {
  compareBulkCardLookupFields,
  findUniqueCatalogueMatch,
  normalizeBulkCardNumber,
  parseBulkCardLookupInput,
} from '../src/admin/bulkCardLookup.js'

test('parses pasted card numbers separated by newlines, commas, semicolons and tabs', () => {
  const rows = parseBulkCardLookupInput('OP15-110\nOP15-111, EB05-025;\tOP18-034')
  assert.deepEqual(rows.map((row) => row.card_number), [
    'OP15-110', 'OP15-111', 'EB05-025', 'OP18-034',
  ])
  assert.equal(rows.every((row) => !row.issue), true)
})

test('normalizes spacing and hyphens without changing the card-number identity', () => {
  assert.equal(normalizeBulkCardNumber(' op-15 - 110 '), 'OP15-110')
  assert.equal(normalizeBulkCardNumber('EB-05-025'), 'EB05-025')
  assert.equal(normalizeBulkCardNumber('OP18-034'), 'OP18-034')
  assert.equal(normalizeBulkCardNumber('not-a-card-number'), '')
})

test('keeps invalid pasted rows visible with a validation issue', () => {
  const rows = parseBulkCardLookupInput('OP15-110\nnot-a-card-number')
  assert.equal(rows[0].issue, '')
  assert.equal(rows[1].card_number, '')
  assert.match(rows[1].issue, /format not recognised/)
})

test('does not mistake a single invalid pasted token for a CSV header', () => {
  const rows = parseBulkCardLookupInput('not-a-card-number')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].card_number, '')
  assert.match(rows[0].issue, /format not recognised/)
})

test('recognizes English abbreviations when narrowing catalogue printing options', () => {
  const matches = [
    { id: 'en', printingKey: 'base', cardNumber: 'OP15-110', name: 'Brahham', language: 'English', languageCode: 'en', setCode: 'OP15', variant: 'Base' },
    { id: 'jp', printingKey: 'base', cardNumber: 'OP15-110', name: 'ブラハム', language: 'Japanese', languageCode: 'jp', setCode: 'OP15', variant: 'Base' },
  ]
  assert.equal(findUniqueCatalogueMatch(matches, { card_number: 'OP15-110', language: 'EN' }).id, 'en')
})

test('parses headed CSV details as uploaded values for later comparison', () => {
  const rows = parseBulkCardLookupInput([
    'Card Number,Card Name,Set Code,Rarity,Language,Power,Price,Quantity',
    'OP15-110,Brahham,OP15,C,Japanese,4000,1.25,2',
  ].join('\n'))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].card_number, 'OP15-110')
  assert.equal(rows[0].name, 'Brahham')
  assert.equal(rows[0].set_code, 'OP15')
  assert.equal(rows[0].language, 'Japanese')
  assert.equal(rows[0].power, '4000')
  assert.equal(rows[0].price_gbp, '1.25')
  assert.equal(rows[0].stock_quantity, '2')
})

test('requires a card-number column for headed CSV files', () => {
  assert.throws(
    () => parseBulkCardLookupInput('Card Name,Set Code\nBrahham,OP15'),
    /Card Number column/,
  )
})

test('automatically narrows to one exact printing when uploaded details disambiguate it', () => {
  const matches = [
    { id: 'en-op15-base', printingKey: 'base', cardNumber: 'OP15-110', name: 'Brahham', language: 'English', languageCode: 'en', setCode: 'OP15', variant: 'Base' },
    { id: 'jp-op15-base', printingKey: 'base', cardNumber: 'OP15-110', name: 'ブラハム', language: 'Japanese', languageCode: 'jp', setCode: 'OP15', variant: 'Base' },
  ]
  assert.equal(findUniqueCatalogueMatch(matches, { card_number: 'OP15-110', language: 'Japanese' }).id, 'jp-op15-base')
  assert.equal(findUniqueCatalogueMatch(matches, { card_number: 'OP15-110' }), null)
})

test('does not treat image-only fallbacks as verified card-detail matches', () => {
  const matches = [{ id: 'fallback', officialImageOnly: true, cardNumber: 'OP18-034', imageUrl: 'https://example.test/card.png' }]
  assert.equal(findUniqueCatalogueMatch(matches, { card_number: 'OP18-034' }), null)
})

test('field comparison flags mismatches and normalizes equivalent values', () => {
  const comparisons = compareBulkCardLookupFields(
    { card_number: 'OP-15-110', set_code: 'OP15', rarity: 'C', language: 'EN', power: '4000' },
    { card_number: 'OP15-110', set_code: 'OP-15', rarity: 'C', language: 'English', power: 4000 },
  )
  assert.equal(comparisons.find((field) => field.key === 'card_number').status, 'match')
  assert.equal(comparisons.find((field) => field.key === 'set_code').status, 'match')
  assert.equal(comparisons.find((field) => field.key === 'language').status, 'match')
  assert.equal(comparisons.find((field) => field.key === 'power').status, 'match')
  assert.equal(comparisons.find((field) => field.key === 'name').status, 'blank-upload')
})
