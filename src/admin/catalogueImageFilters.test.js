import test from 'node:test'
import assert from 'node:assert/strict'
import { filterCatalogueImageEntries, getCatalogueImageFilterOptions } from './catalogueImageFilters.js'
import { isMissingCatalogueOverridesTable } from './catalogueImageCorrections.js'

const entries = [
  { id: 'op15-yellow-uc', cardNumber: 'OP15-001', setCode: 'OP-15', rarity: 'UC', category: 'Character', colorValues: ['Yellow'], languageCode: 'en' },
  { id: 'op15-red-c', cardNumber: 'OP15-002', setCode: 'OP-15', rarity: 'C', category: 'Character', colorValues: ['Red'], languageCode: 'en' },
  { id: 'op17-yellow-uc', cardNumber: 'OP17-001', setCode: 'OP-17', rarity: 'UC', category: 'Character', colorValues: ['Yellow'], languageCode: 'en' },
  { id: 'op15-yellow-jp', cardNumber: 'OP15-001', setCode: 'OP-15', rarity: 'UC', category: 'Character', colorValues: ['Yellow'], languageCode: 'jp' },
]

test('Sample Library filters combine set, colour, rarity and language using AND logic', () => {
  const result = filterCatalogueImageEntries(entries, {
    set: 'OP-15',
    color: 'Yellow',
    rarity: 'UC',
    language: 'en',
  })
  assert.deepEqual(result.map((entry) => entry.id), ['op15-yellow-uc'])
})

test('Sample Library exact card-number filter excludes similar card numbers', () => {
  const result = filterCatalogueImageEntries(entries, {
    cardNumber: 'OP15-001',
    set: 'OP-15',
    language: 'en',
  })
  assert.deepEqual(result.map((entry) => entry.id), ['op15-yellow-uc'])
})

test('Sample Library exposes filter values from the full reference entries', () => {
  const filters = getCatalogueImageFilterOptions(entries)
  assert.deepEqual(filters.sets, ['OP-15', 'OP-17'])
  assert.deepEqual(filters.colors, ['Red', 'Yellow'])
  assert.deepEqual(filters.rarities, ['C', 'UC'])
  assert.deepEqual(filters.languages, ['en', 'jp'])
})


test('Sample Library remains browseable when the optional saved-corrections table is absent', () => {
  assert.equal(isMissingCatalogueOverridesTable({
    code: 'PGRST205',
    message: "Could not find the table 'public.card_catalogue_overrides' in the schema cache",
  }), true)
  assert.equal(isMissingCatalogueOverridesTable({ code: '42P01', message: 'relation does not exist' }), true)
  assert.equal(isMissingCatalogueOverridesTable({ code: '42501', message: 'permission denied' }), false)
  assert.equal(isMissingCatalogueOverridesTable({ code: 'PGRST204', message: 'column missing' }), false)
})
