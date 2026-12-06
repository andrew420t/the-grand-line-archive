import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCatalogueReviewDraft, buildProductEditPayload, parseInventoryStockUpdate, productUpdateFailure, saveProductBulkCategory } from '../src/admin/productEditPayload.js'

const fields = [
  { key: 'name', column: 'name', required: true },
  { key: 'card_number', column: 'card_number' },
  { key: 'effect_text', column: 'effect_text' },
  { key: 'power', column: 'power', numeric: true },
  { key: 'rarity', column: 'rarity', options: ['Common', 'Rare'] },
  { key: 'set_id', column: 'set_id', select: 'sets' },
  { key: 'featured', column: 'featured', checkbox: true },
]

test('cleared optional text, numeric and select fields are saved as null', () => {
  const payload = buildProductEditPayload(fields, {
    name: 'Luffy',
    card_number: '',
    effect_text: '   ',
    power: '',
    rarity: '',
    set_id: '',
    featured: false,
  }, { updated_at: 'old' }, '2026-11-23T00:00:00.000Z')
  assert.equal(payload.name, 'Luffy')
  assert.equal(payload.card_number, null)
  assert.equal(payload.effect_text, null)
  assert.equal(payload.power, null)
  assert.equal(payload.rarity, null)
  assert.equal(payload.set_id, null)
  assert.equal(payload.featured, false)
  assert.equal(payload.updated_at, '2026-11-23T00:00:00.000Z')
})

test('keeps non-empty values and converts numeric fields', () => {
  const payload = buildProductEditPayload(fields, {
    name: 'Roronoa Zoro',
    card_number: 'OP01-001',
    effect_text: 'Draw one card.',
    power: '5000',
    rarity: 'Leader',
    set_id: 'set-1',
    featured: true,
  }, {})
  assert.equal(payload.card_number, 'OP01-001')
  assert.equal(payload.power, 5000)
  assert.equal(payload.rarity, 'Leader')
  assert.equal(payload.set_id, 'set-1')
  assert.equal(payload.featured, true)
  assert.equal('updated_at' in payload, false)
})

test('editing ordinary card fields does not overwrite exact catalogue printing identity', () => {
  const raw = {
    catalogue_match_id: 'printing-kaido-parallel:en:product-op17',
    catalogue_printing_key: 'printing-kaido-parallel',
    catalogue_reference_image_url: 'https://example.test/kaido-parallel.png',
    catalogue_reference_image_source: 'Bandai official image',
    reference_image_url: 'https://example.test/legacy-reference.png',
    reference_printing_key: 'printing-kaido-parallel',
    updated_at: 'old',
  }
  const payload = buildProductEditPayload(fields, {
    name: 'Kaido',
    card_number: 'OP17-062',
    effect_text: 'Updated effect text',
    power: '12000',
    rarity: 'Secret Rare',
    set_id: 'set-op17',
    featured: false,
  }, raw)

  for (const key of Object.keys(raw).filter((key) => key !== 'updated_at')) {
    assert.equal(key in payload, false, `edit payload must not overwrite ${key}`)
  }
})


test('inventory inline updates accept explicit zero values', () => {
  assert.deepEqual(parseInventoryStockUpdate({ stock: '0', price: '0' }, { stock_quantity: 4, price: 2.5 }), {
    stock_quantity: 0, price: 0,
  })
})

test('inventory inline updates reject blank and invalid values', () => {
  assert.equal(parseInventoryStockUpdate({ stock: '', price: '2' }, { stock_quantity: 4, price: 2 }), null)
  assert.equal(parseInventoryStockUpdate({ stock: '-1', price: '2' }, {}), null)
  assert.equal(parseInventoryStockUpdate({ stock: '1.5', price: '2' }, {}), null)
  assert.equal(parseInventoryStockUpdate({ stock: '1', price: 'NaN' }, {}), null)
})


test('product deletion requires a confirmed deleted row', async () => {
  const { productDeleteFailure } = await import('../src/admin/productEditPayload.js')
  assert.equal(productDeleteFailure({ data: { id: 'product-1' }, error: null }), '')
  assert.equal(productDeleteFailure({ data: null, error: null }), 'Product was not found or deletion was not permitted.')
  assert.equal(productDeleteFailure({ data: null, error: { message: 'RLS denied' } }), 'RLS denied')
})

test('product updates require a confirmed affected row', () => {
  assert.equal(productUpdateFailure({ data: { id: 'product-1' }, error: null }), '')
  assert.equal(productUpdateFailure({ data: null, error: null }), 'Product was not found or the update was not permitted.')
  assert.equal(productUpdateFailure({ data: null, error: { message: 'RLS denied' } }), 'RLS denied')
})

test('bulk category can be added and removed through the edit-card checkbox payload', () => {
  const bulkField = [{ key: 'is_bulk', column: 'is_bulk', checkbox: true }]
  const addToBulk = buildProductEditPayload(bulkField, { is_bulk: true }, { is_bulk: false })
  const removeFromBulk = buildProductEditPayload(bulkField, { is_bulk: false }, { is_bulk: true })

  assert.deepEqual(addToBulk, { is_bulk: true })
  assert.deepEqual(removeFromBulk, { is_bulk: false })
})

test('inventory filter separates regular cards from bulk and supports all inventory and search', async () => {
  const { filterInventoryProducts } = await import('../src/admin/productEditPayload.js')
  const products = [
    { id: 'regular-1', name: 'Luffy', rarity: 'Leader', raw: { card_number: 'OP01-001', is_bulk: false } },
    { id: 'bulk-1', name: 'Bulk Luffy', rarity: 'Common', raw: { card_number: 'OP01-002', is_bulk: true } },
    { id: 'legacy-1', name: 'Zoro', rarity: 'Rare', raw: { card_number: 'OP01-003' } },
    { id: 'published-1', name: 'Nami', rarity: 'Super Rare', raw: { card_number: 'OP01-004', status: 'active' } },
    { id: 'private-1', name: 'Sanji', rarity: 'Rare', raw: { card_number: 'OP01-005', status: 'inactive' } },
  ]

  assert.deepEqual(filterInventoryProducts(products).map((product) => product.id), ['regular-1', 'legacy-1', 'published-1', 'private-1'])
  assert.deepEqual(filterInventoryProducts(products, '', 'bulk').map((product) => product.id), ['bulk-1'])
  assert.deepEqual(filterInventoryProducts(products, '', 'all').map((product) => product.id), ['regular-1', 'bulk-1', 'legacy-1', 'published-1', 'private-1'])
  assert.deepEqual(filterInventoryProducts(products, 'op01-002', 'all').map((product) => product.id), ['bulk-1'])
  assert.deepEqual(filterInventoryProducts(products, 'zoro', 'regular').map((product) => product.id), ['legacy-1'])
  assert.deepEqual(filterInventoryProducts(products, '', 'all', 'published').map((product) => product.id), ['published-1'])
  assert.deepEqual(filterInventoryProducts(products, '', 'all', 'private').map((product) => product.id), ['regular-1', 'bulk-1', 'legacy-1', 'private-1'])
  assert.deepEqual(filterInventoryProducts(products, 'sanji', 'all', 'private').map((product) => product.id), ['private-1'])
  assert.deepEqual(filterInventoryProducts(products, '', 'regular', 'published').map((product) => product.id), ['published-1'])
})

test('bulk category persistence requests the selected value and verifies the returned database state', async () => {
  const calls = []
  const client = {
    from(table) {
      calls.push(['from', table])
      return {
        update(payload) {
          calls.push(['update', payload])
          return {
            eq(column, value) {
              calls.push(['eq', column, value])
              return {
                select(columns) {
                  calls.push(['select', columns])
                  return {
                    async maybeSingle() {
                      calls.push(['maybeSingle'])
                      return { data: { id: 'product-1', is_bulk: payload.is_bulk }, error: null }
                    },
                  }
                },
              }
            },
          }
        },
      }
    },
  }

  assert.deepEqual(await saveProductBulkCategory(client, 'product-1', true), {
    id: 'product-1',
    is_bulk: true,
  })
  assert.deepEqual(await saveProductBulkCategory(client, 'product-1', false), {
    id: 'product-1',
    is_bulk: false,
  })
  assert.deepEqual(calls.filter(([kind]) => kind === 'update').map(([, payload]) => payload.is_bulk), [true, false])
  assert.deepEqual(calls.filter(([kind]) => kind === 'select').map(([, columns]) => columns), ['id,is_bulk', 'id,is_bulk'])
})

test('bulk category persistence rejects unconfirmed writes instead of showing success', async () => {
  const client = {
    from() {
      return {
        update() {
          return {
            eq() {
              return {
                select() {
                  return {
                    async maybeSingle() {
                      return { data: { id: 'product-1', is_bulk: false }, error: null }
                    },
                  }
                },
              }
            },
          }
        },
      }
    },
  }

  await assert.rejects(
    () => saveProductBulkCategory(client, 'product-1', true),
    /did not confirm the requested Bulk category/,
  )
})


test('catalogue match prepares an editable draft and only fills blank fields', () => {
  const raw = {
    name: 'My existing card title',
    card_number: 'OP16-118',
    language: '',
    rarity: '',
    power: 5000,
    effect_text: null,
    set_id: '',
    category_id: 'category-existing',
    catalogue_match_id: '',
    catalogue_printing_key: '',
    catalogue_reference_image_url: '',
    reference_image_url: '',
  }
  const details = {
    name: 'Portgas D. Ace',
    card_number: 'OP16-118',
    language: 'English',
    rarity: 'Secret Rare',
    power: 6000,
    effect_text: 'Catalogue effect',
    catalogue_match_id: 'match-ace-base',
    catalogue_printing_key: 'printing-ace-base',
    catalogue_reference_image_url: 'https://example.test/ace-sample.png',
    catalogue_reference_image_source: 'Bandai sample',
    reference_image_url: 'https://example.test/ace-sample.png',
  }
  const draft = buildCatalogueReviewDraft(raw, details, 'set-op16', 'category-character')

  assert.deepEqual(draft.values, {
    language: 'English',
    rarity: 'Secret Rare',
    effect_text: 'Catalogue effect',
    set_id: 'set-op16',
  })
  assert.equal(draft.payload.catalogue_match_id, 'match-ace-base')
  assert.equal(draft.payload.catalogue_printing_key, 'printing-ace-base')
  assert.equal(draft.payload.catalogue_reference_image_url, 'https://example.test/ace-sample.png')
  assert.equal(draft.payload.reference_image_url, 'https://example.test/ace-sample.png')
  assert.equal('name' in draft.payload, false)
  assert.equal('power' in draft.values, false)
  assert.equal('category_id' in draft.values, false)
})


test('card editor saves explicit character assignment and both trigger translations independently', () => {
  const bilingualFields = [
    { key: 'character_collection_key', column: 'character_collection_key', select: 'characters' },
    { key: 'trigger_text_en', column: 'trigger_text_en' },
    { key: 'trigger_text_ja', column: 'trigger_text_ja' },
  ]
  const payload = buildProductEditPayload(bilingualFields, {
    character_collection_key: 'ace',
    trigger_text_en: '[Trigger] Draw one card.',
    trigger_text_ja: '【トリガー】カードを1枚引く。',
  }, {
    character_collection_key: null,
    trigger_text_en: null,
    trigger_text_ja: null,
  })
  assert.deepEqual(payload, {
    character_collection_key: 'ace',
    trigger_text_en: '[Trigger] Draw one card.',
    trigger_text_ja: '【トリガー】カードを1枚引く。',
  })
})

test('clearing character assignment and trigger translations stores nulls', () => {
  const bilingualFields = [
    { key: 'character_collection_key', column: 'character_collection_key', select: 'characters' },
    { key: 'trigger_text_en', column: 'trigger_text_en' },
    { key: 'trigger_text_ja', column: 'trigger_text_ja' },
  ]
  const payload = buildProductEditPayload(bilingualFields, {
    character_collection_key: '',
    trigger_text_en: '',
    trigger_text_ja: '',
  }, {})
  assert.deepEqual(payload, {
    character_collection_key: null,
    trigger_text_en: null,
    trigger_text_ja: null,
  })
})
