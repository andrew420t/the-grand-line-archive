import assert from 'node:assert/strict'
import test from 'node:test'
import { filterCatalogueImageEntries, getCatalogueImageFilterOptions, getCardNumberSetCode, dedupePrintingProducts, getCatalogueProductSetCode, getCatalogueProductSetCodes } from '../src/admin/catalogueImageFilters.js'
import { getEb05SupplementalMatches } from '../src/admin/eb05OfficialCatalogue.js'

const entries = [
  { id: 'a', cardNumber: 'OP12-002', name: 'Edward.Newgate', languageCode: 'en', setCode: 'OP-12', setCodes: ['OP-12'], rarity: 'UC', category: 'Character', colorValues: ['Red'], variant: 'base', imageStatus: 'available' },
  { id: 'b', cardNumber: 'OP12-002', name: 'Edward.Newgate', languageCode: 'jp', setCode: 'OP-12', setCodes: ['OP-12'], rarity: 'UC', category: 'Character', colorValues: ['Red'], variant: 'base', imageStatus: 'missing' },
  { id: 'c', cardNumber: 'OP12-002', name: 'Edward.Newgate', languageCode: 'tcgcsv', setCode: 'PRB-01', setCodes: ['PRB-01'], rarity: 'P', category: 'Character', colorValues: ['Red'], variant: 'stamped', imageStatus: 'fallback' },
  { id: 'd', cardNumber: 'OP12-010', name: 'Whitebeard Pirates', languageCode: 'cn', setCode: 'OP-12', setCodes: ['OP-12'], rarity: 'R', category: 'Event', colorValues: ['Blue'], variant: 'parallel', imageStatus: 'available' },
]

test('filters catalogue rows by set, language, rarity, type, colour, variant and image state', () => {
  assert.deepEqual(filterCatalogueImageEntries(entries, { set: 'OP-12' }).map(x => x.id), ['a', 'b', 'd'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { language: 'cn' }).map(x => x.id), ['d'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { rarity: 'UC', cardType: 'Character', color: 'Red' }).map(x => x.id), ['a', 'b'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { variant: 'stamped' }).map(x => x.id), ['c'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { imageStatus: 'missing' }).map(x => x.id), ['b'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { imageStatus: 'fallback' }).map(x => x.id), ['c'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { imageStatus: 'available' }).map(x => x.id), ['a', 'c', 'd'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { query: 'Whitebeard' }).map(x => x.id), ['d'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { cardNumber: 'OP12-010' }).map(x => x.id), ['d'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { cardNumber: 'OP12-002' }).map(x => x.id), ['a', 'b', 'c'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { sortBy: 'card-number-desc' }).map(x => x.id), ['d', 'a', 'b', 'c'])
  assert.deepEqual(filterCatalogueImageEntries(entries, { sortBy: 'card-number-asc' }).map(x => x.id), ['a', 'b', 'c', 'd'])
})

test('exposes only filter values supported by actual catalogue entries', () => {
  const options = getCatalogueImageFilterOptions(entries)
  assert.deepEqual(options.languages, ['cn', 'en', 'jp', 'tcgcsv'])
  assert.deepEqual(options.sets, ['OP-12', 'PRB-01'])
  assert.deepEqual(options.cardNumberSets, ['OP-12'])
  assert.deepEqual(options.rarities, ['P', 'R', 'UC'])
  assert.deepEqual(options.cardTypes, ['Character', 'Event'])
  assert.deepEqual(options.colors, ['Blue', 'Red'])
  assert.deepEqual(options.variants, ['base', 'parallel', 'stamped'])
})

test('keeps product release set separate from the original set in the card number', () => {
  const printings = [
    { id: 'sp-in-op18', cardNumber: 'OP13-012', name: 'Nefeltari Vivi', languageCode: 'en', setCode: 'OP-18', setCodes: ['OP-18'], rarity: 'SP CARD', variant: 'SP CARD' },
    { id: 'op18-base', cardNumber: 'OP18-001', name: 'Karoo', languageCode: 'en', setCode: 'OP-18', setCodes: ['OP-18'], rarity: 'L', variant: 'Base' },
    { id: 'op13-original', cardNumber: 'OP13-012', name: 'Nefeltari Vivi', languageCode: 'en', setCode: 'OP-13', setCodes: ['OP-13'], rarity: 'R', variant: 'Base' },
    { id: 'st24-sp-in-op18', cardNumber: 'ST24-004', name: 'Law & Bepo', languageCode: 'en', setCode: 'OP-18', setCodes: ['OP-18'], rarity: 'SP CARD', variant: 'SP CARD' },
  ]

  assert.equal(getCardNumberSetCode('OP13-012'), 'OP-13')
  assert.equal(getCardNumberSetCode('ST24-004'), 'ST-24')
  assert.equal(getCardNumberSetCode('OP18-001'), 'OP-18')
  assert.equal(getCardNumberSetCode('DON!!'), '')

  assert.deepEqual(filterCatalogueImageEntries(printings, { set: 'OP-18' }).map((x) => x.id), [
    'sp-in-op18', 'op18-base', 'st24-sp-in-op18',
  ])
  assert.deepEqual(filterCatalogueImageEntries(printings, { cardNumberSet: 'OP-13' }).map((x) => x.id), [
    'op13-original', 'sp-in-op18',
  ])
  assert.deepEqual(filterCatalogueImageEntries(printings, { set: 'OP-18', cardNumberSet: 'OP-13' }).map((x) => x.id), [
    'sp-in-op18',
  ])
  assert.deepEqual(filterCatalogueImageEntries(printings, { set: 'OP-18', cardNumberSet: 'ST-24' }).map((x) => x.id), [
    'st24-sp-in-op18',
  ])
  assert.deepEqual(getCatalogueImageFilterOptions(printings).cardNumberSets, ['OP-13', 'OP-18', 'ST-24'])
})


test('card-number filter is exact after normalising spaces and separators', () => {
  const records = [
    { id: 'op18', cardNumber: 'OP18-001', languageCode: 'en', setCode: 'OP-18', rarity: 'L' },
    { id: 'op15', cardNumber: 'OP15-075', languageCode: 'en', setCode: 'OP-15', rarity: 'UC' },
    { id: 'op18-jp', cardNumber: 'OP-18-001', languageCode: 'jp', setCode: 'OP-18', rarity: 'L' },
  ]
  assert.deepEqual(filterCatalogueImageEntries(records, { cardNumber: 'OP18-001' }).map((x) => x.id).sort(), ['op18', 'op18-jp'])
  assert.deepEqual(filterCatalogueImageEntries(records, { cardNumber: ' OP 18 001 ' }).map((x) => x.id).sort(), ['op18', 'op18-jp'])
  assert.deepEqual(filterCatalogueImageEntries(records, { cardNumber: 'OP18-001', set: 'OP-15', rarity: 'UC' }), [])
  assert.deepEqual(filterCatalogueImageEntries(records, { cardNumber: 'OP18-001', set: 'OP-18', rarity: 'L' }).map((x) => x.id).sort(), ['op18', 'op18-jp'])
})

test('all active filters intersect and cannot leak OP15 results into an OP18 card-number search', () => {
  const records = [
    { id: 'wrong-op15-uc', cardNumber: 'OP15-075', name: 'Karoo', languageCode: 'en', setCode: 'OP-15', rarity: 'UC', category: 'Character', colorValues: ['Yellow'], variant: 'Parallel', imageStatus: 'available' },
    { id: 'right-op18', cardNumber: 'OP18-001', name: 'Karoo', languageCode: 'en', setCode: 'OP-18', rarity: 'L', category: 'Leader', colorValues: ['Yellow'], variant: 'Base', imageStatus: 'available' },
    { id: 'op15-genuine', cardNumber: 'OP13-012', name: 'Nefeltari Vivi', languageCode: 'en', setCode: 'OP-15', setCodes: ['OP-15'], rarity: 'UC', category: 'Character', colorValues: ['Blue'], variant: 'Parallel', imageStatus: 'available' },
  ]
  assert.deepEqual(filterCatalogueImageEntries(records, {
    cardNumber: 'OP18-001', set: 'OP-15', rarity: 'UC', language: 'en',
  }), [])
  assert.deepEqual(filterCatalogueImageEntries(records, {
    set: 'OP-15', cardNumberSet: 'OP-13', rarity: 'UC', cardType: 'Character',
    language: 'en', variant: 'Parallel',
  }).map((x) => x.id), ['op15-genuine'])
  assert.deepEqual(filterCatalogueImageEntries(records, {
    set: 'OP-15', rarity: 'UC', language: 'en',
  }).map((x) => x.id), ['op15-genuine', 'wrong-op15-uc'])
})

test('keeps English and Japanese records and distinct variants/release products separate', () => {
  const records = [
    { id: 'en-base-op15', cardNumber: 'OP13-012', languageCode: 'en', setCode: 'OP-15', rarity: 'UC', variant: 'Base' },
    { id: 'jp-base-op15', cardNumber: 'OP13-012', languageCode: 'jp', setCode: 'OP-15', rarity: 'UC', variant: 'Base' },
    { id: 'en-parallel-op15', cardNumber: 'OP13-012', languageCode: 'en', setCode: 'OP-15', rarity: 'UC', variant: 'Parallel' },
    { id: 'en-reprint-prb', cardNumber: 'OP13-012', languageCode: 'en', setCode: 'PRB-01', rarity: 'UC', variant: 'Parallel' },
  ]
  assert.deepEqual(filterCatalogueImageEntries(records, { set: 'OP-15', language: 'en' }).map((x) => x.id), ['en-base-op15', 'en-parallel-op15'])
  assert.deepEqual(filterCatalogueImageEntries(records, { set: 'PRB-01', cardNumberSet: 'OP-13' }).map((x) => x.id), ['en-reprint-prb'])
})

test('deduplicates repeated links to one product but preserves different release products', () => {
  const products = [
    { key: 'op15', code: 'OP15', name: 'OP-15' },
    { key: 'op15', code: 'OP15', name: 'OP-15 duplicate link' },
    { key: 'prb1', code: 'PRB01', name: 'PRB-01' },
  ]
  assert.deepEqual(dedupePrintingProducts(products), [products[0], products[2]])
  assert.deepEqual(dedupePrintingProducts([]), [])
})


test('prefers a named product over a generic Other Product Card link for one printing', () => {
  const generic = { key: 'en:569801', name: 'Other Product Card' }
  const named = { key: 'en:src_a521deb08741', name: 'Premium Card Collection -Best Selection Vol.6-' }
  const otherRelease = { key: 'en:prb01', code: 'PRB-01', name: 'Premium Booster' }

  assert.deepEqual(dedupePrintingProducts([generic, named]), [named])
  assert.deepEqual(dedupePrintingProducts([generic]), [generic])
  assert.deepEqual(dedupePrintingProducts([generic, named, otherRelease]), [named, otherRelease])
})

test('uses the linked named product as release identity instead of the original card-number set', () => {
  assert.equal(getCatalogueProductSetCode(
    { key: 'en:src_a521deb08741', name: 'Premium Card Collection -Best Selection Vol.6-' },
    'OP15-075',
  ), 'Premium Card Collection -Best Selection Vol.6-')
  assert.equal(getCatalogueProductSetCode(
    { key: 'en:569115', code: 'OP15-EB04', name: 'Adventure on Kami’s Island' },
    'OP15-075',
  ), 'OP15-EB04')
  assert.equal(getCatalogueProductSetCode(
    { key: 'en:569801', name: 'Other Product Card' },
    'OP15-075',
  ), 'OP-15')

  const premiumPrinting = {
    id: 'op15-075-premium',
    cardNumber: 'OP15-075',
    setCode: getCatalogueProductSetCode(
      { key: 'en:src_a521deb08741', name: 'Premium Card Collection -Best Selection Vol.6-' },
      'OP15-075',
    ),
  }
  assert.deepEqual(filterCatalogueImageEntries([premiumPrinting], { set: 'OP-15' }), [])
  assert.deepEqual(filterCatalogueImageEntries([premiumPrinting], { set: premiumPrinting.setCode }).map((entry) => entry.id), ['op15-075-premium'])
})


test('prefers official product-set relationships when a release product spans sets', () => {
  const linkedSets = ['EB-04', 'OP-15']
  assert.equal(getCatalogueProductSetCode(
    { key: 'en:569115', code: 'OP15-EB04' },
    'OP15-075',
    linkedSets,
  ), 'OP-15')
  assert.equal(getCatalogueProductSetCode(
    { key: 'en:569115', code: 'OP15-EB04' },
    'EB04-001',
    linkedSets,
  ), 'EB-04')
  assert.equal(getCatalogueProductSetCode(
    { key: 'en:src_a521deb08741', name: 'Premium Card Collection -Best Selection Vol.6-' },
    'OP15-075',
    [],
  ), 'Premium Card Collection -Best Selection Vol.6-')
})


test('assigns combined release-product cards only to the set matching their card-number prefix', () => {
  const combinedProductSets = ['EB-04', 'OP-15']
  assert.deepEqual(getCatalogueProductSetCodes(combinedProductSets, 'OP15-075'), ['OP-15'])
  assert.deepEqual(getCatalogueProductSetCodes(combinedProductSets, 'EB04-001'), ['EB-04'])
  assert.deepEqual(getCatalogueProductSetCodes(combinedProductSets, 'ST24-004'), ['EB-04', 'OP-15'])
})


test('clearing every Image Library filter restores all catalogue entries', () => {
  assert.deepEqual(filterCatalogueImageEntries(entries, {}).map((entry) => entry.id), entries.map((entry) => entry.id))
})

test('EB-05 reprints retain EB-05 release set and original card-number set independently', () => {
  const reprint = getEb05SupplementalMatches('EB03-001').find((entry) => entry.languageCode === 'en')
  assert.ok(reprint)
  assert.equal(reprint.setCode, 'EB-05')
  assert.equal(getCardNumberSetCode(reprint.cardNumber), 'EB-03')
  assert.deepEqual(filterCatalogueImageEntries([reprint], { set: 'EB-05' }).map((entry) => entry.id), [reprint.id])
  assert.deepEqual(filterCatalogueImageEntries([reprint], { cardNumberSet: 'EB-03' }).map((entry) => entry.id), [reprint.id])
  assert.deepEqual(filterCatalogueImageEntries([reprint], { set: 'EB-05', cardNumberSet: 'EB-03' }).map((entry) => entry.id), [reprint.id])
  assert.deepEqual(filterCatalogueImageEntries([reprint], { set: 'EB-03' }), [])
})


test('quick card-number suffix narrows within the selected set and intersects with other filters', () => {
  const records = [
    { id: 'op15-001', cardNumber: 'OP15-001', languageCode: 'en', setCode: 'OP-15', rarity: 'L' },
    { id: 'op15-101', cardNumber: 'OP15-101', languageCode: 'en', setCode: 'OP-15', rarity: 'UC' },
    { id: 'op14-001', cardNumber: 'OP14-001', languageCode: 'en', setCode: 'OP-14', rarity: 'L' },
    { id: 'eb05-001', cardNumber: 'EB05-001', languageCode: 'en', setCode: 'EB-05', rarity: 'R' },
    { id: 'reprint-op15-001', cardNumber: 'OP15-001', languageCode: 'jp', setCode: 'PRB-02', rarity: 'L' },
  ]
  assert.deepEqual(filterCatalogueImageEntries(records, { set: 'OP-15', cardNumberSuffix: '001' }).map((x) => x.id), ['op15-001'])
  assert.deepEqual(filterCatalogueImageEntries(records, { set: 'EB-05', cardNumberSuffix: '001' }).map((x) => x.id), ['eb05-001'])
  assert.deepEqual(filterCatalogueImageEntries(records, { set: 'OP-15', cardNumberSuffix: '101', rarity: 'UC' }).map((x) => x.id), ['op15-101'])
  assert.deepEqual(filterCatalogueImageEntries(records, { set: 'OP-15', cardNumberSuffix: '001', language: 'jp' }), [])
  assert.deepEqual(filterCatalogueImageEntries(records, { cardNumberSuffix: '001' }).map((x) => x.id), ['op15-001', 'op14-001', 'eb05-001', 'reprint-op15-001'])
  assert.deepEqual(filterCatalogueImageEntries(records, { set: 'OP-15', cardNumberSuffix: '01' }).map((x) => x.id), ['op15-001'])
})
