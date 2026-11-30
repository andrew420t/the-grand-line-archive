import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCardDetails } from '../src/admin/cardParser.js'

test('parses clearly labelled card details and keeps their OCR confidence', () => {
  const text = [
    'CARD NAME: Monkey D. Luffy',
    'CARD NUMBER: OP05-119',
    'RARITY: SUPER RARE',
    'COLOR: RED',
    'POWER: 5000',
    'COST: 5',
    'TYPE: CHARACTER',
    'LANGUAGE: ENGLISH',
    'On Play: Draw 1 card.',
  ].join('\n')
  const lines = text.split('\n').map((line) => ({ text: line, confidence: 96 }))

  const fields = parseCardDetails(text, lines)

  assert.equal(fields.name.value, 'Monkey D. Luffy')
  assert.equal(fields.card_number.value, 'OP05-119')
  assert.equal(fields.set_code.value, 'OP05')
  assert.equal(fields.rarity.value, 'Super Rare')
  assert.equal(fields.color.value, 'Red')
  assert.equal(fields.power.value, '5000')
  assert.equal(fields.cost.value, '5')
  assert.equal(fields.card_type.value, 'Character')
  assert.equal(fields.classification.value, 'Character')
  assert.equal(fields.language.value, 'English')
  assert.equal(fields.effect_text.value, 'On Play: Draw 1 card.')
  assert.equal(fields.name.needsReview, false)
})

test('leaves absent fields blank rather than inventing card details', () => {
  const fields = parseCardDetails('OP05-119\n5000\nA character sails away.')

  assert.equal(fields.card_number.value, 'OP05-119')
  assert.equal(fields.set_code.value, 'OP05')
  assert.equal(fields.name.value, '')
  assert.equal(fields.rarity.value, '')
  assert.equal(fields.color.value, '')
  assert.equal(fields.power.value, '')
  assert.equal(fields.cost.value, '')
  assert.equal(fields.card_type.value, '')
  assert.equal(fields.effect_text.value, '')
  assert.equal(fields.language.value, '')
})

test('flags low-confidence OCR for manual verification', () => {
  const fields = parseCardDetails('CARD NAME: Trafalgar Law', [
    { text: 'CARD NAME: Trafalgar Law', confidence: 51 },
  ])

  assert.equal(fields.name.value, 'Trafalgar Law')
  assert.equal(fields.name.confidence, 51)
  assert.equal(fields.name.needsReview, true)
})

test('normalizes common OCR zero-versus-letter errors in set codes', () => {
  const cases = [
    ['OPO02-009', 'OP02-009'],
    ['OPO7-057', 'OP07-057'],
    ['EBOO1-008', 'EB01-008'],
    ['EBO2-015', 'EB02-015'],
    ['PRBO1-001', 'PRB01-001'],
    ['PRBO2-050', 'PRB02-050'],
    ['STO1-004', 'ST01-004'],
    ['OPO09-485', 'OP09-485'],
  ]
  for (const [ocr, expected] of cases) {
    const fields = parseCardDetails(ocr)
    assert.equal(fields.card_number.value, expected, `expected ${ocr} to normalize to ${expected}`)
    assert.equal(fields.set_code.value, expected.slice(0, expected.indexOf('-')))
  }
})

test('uses selected OCR language when English or Japanese is not explicitly detectable', () => {
  assert.equal(parseCardDetails('OP01-001 Roronoa Zoro', [], 'eng').language.value, 'English')
  assert.equal(parseCardDetails('OP01-001 ゾロ', [], 'jpn').language.value, 'Japanese')
})

test('Japanese script takes precedence over English OCR language selection', () => {
  assert.equal(parseCardDetails('OP01-001 ゾロ', [], 'eng').language.value, 'Japanese')
})

test('extracts and normalizes card numbers across multiple enlarged scan areas', async () => {
  const { extractCardNumberCandidates } = await import('../src/admin/cardNumberCandidates.js')
  const candidates = extractCardNumberCandidates([
    { label: 'Bottom-left', text: 'OP O1-OO1', confidence: 82 },
    { label: 'Full bottom edge', text: 'OP01-001', confidence: 94 },
    { label: 'Bottom-right', text: 'copyright 2026', confidence: 99 },
  ])
  assert.equal(candidates[0].number, 'OP01-001')
  assert.equal(candidates[0].occurrences, 2)
  assert.equal(candidates[0].confidence, 88)
  assert.deepEqual(candidates[0].sources, ['Bottom-left', 'Full bottom edge'])
})

test('normalizes common OCR confusions in card-number prefixes', async () => {
  const { extractCardNumberCandidates } = await import('../src/admin/cardNumberCandidates.js')
  const cases = [
    ['0P01-001', 'OP01-001'],
    ['E801-014', 'EB01-014'],
    ['5T02-006', 'ST02-006'],
    ['PR801-001', 'PRB01-001'],
    ['P-001', 'P-001'],
  ]
  for (const [text, expected] of cases) {
    assert.equal(extractCardNumberCandidates([{ text, confidence: 90 }])[0]?.number, expected)
  }
})

test('keeps only the first three card-number digits when OCR appends nearby noise', async () => {
  const { extractCardNumberCandidates } = await import('../src/admin/cardNumberCandidates.js')
  const cases = [
    ['OP05-06743', 'OP05-067'],
    ['EB01-0148', 'EB01-014'],
    ['OP05-067NET', 'OP05-067'],
  ]
  for (const [text, expected] of cases) {
    const candidates = extractCardNumberCandidates([{ text, confidence: 14 }])
    assert.equal(candidates[0]?.number, expected, `expected ${text} to resolve to ${expected}`)
  }
})

test('card detail parser trims OCR suffixes after the three-digit collector number', () => {
  assert.equal(parseCardDetails('OP05-06743').card_number.value, 'OP05-067')
  assert.equal(parseCardDetails('EB01-0148').card_number.value, 'EB01-014')
})

test('number-only OCR accepts only OP/EB plus two set digits, dash and three card digits', async () => {
  const { extractOpEbCardNumberCandidates } = await import('../src/admin/cardNumberCandidates.js')
  const cases = [
    ['OP05-067', 'OP05-067'],
    ['EB01-014', 'EB01-014'],
    ['POP05-06756 3 57', 'OP05-067'],
    ['P OP05-067', 'OP05-067'],
    ['0P05-067', 'OP05-067'],
    ['5P05-067', 'OP05-067'],
    ['E801-014', 'EB01-014'],
    ['OP O5-067', 'OP05-067'],
    ['EB01-0O4', 'EB01-004'],
  ]
  for (const [text, expected] of cases) {
    assert.equal(extractOpEbCardNumberCandidates([{ text, confidence: 25 }])[0]?.number, expected, `expected ${text} to resolve to ${expected}`)
  }
})

test('number-only OCR ignores rarity text and does not accept non-OP/EB card prefixes', async () => {
  const { extractOpEbCardNumberCandidates } = await import('../src/admin/cardNumberCandidates.js')
  const candidates = extractOpEbCardNumberCandidates([
    { text: 'SP P OP05-067 SEC 2', confidence: 40 },
    { text: 'ST01-001', confidence: 95 },
    { text: 'PRB01-001', confidence: 95 },
    { text: 'P-001', confidence: 95 },
  ])
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].number, 'OP05-067')
})

test('number-only OCR requires exactly two set digits and three collector digits', async () => {
  const { extractOpEbCardNumberCandidates } = await import('../src/admin/cardNumberCandidates.js')
  const candidates = extractOpEbCardNumberCandidates([
    { text: 'OP5-067', confidence: 95 },
    { text: 'OP005-067', confidence: 95 },
    { text: 'OP05-67', confidence: 95 },
    { text: 'EB01-001', confidence: 95 },
  ])
  assert.deepEqual(candidates.map((candidate) => candidate.number), ['EB01-001'])
})


test('recognizes Chinese card language from simplified Chinese script and selected OCR language', () => {
  assert.equal(parseCardDetails('OP01-001 蒙奇·D·路飞').language.value, 'Chinese')
  assert.equal(parseCardDetails('OP01-001 Card', [], 'chi_sim').language.value, 'Chinese')
})
