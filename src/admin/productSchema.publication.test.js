import test from 'node:test'
import assert from 'node:assert/strict'
import { buildNewProductPayload, PRODUCT_STATUS } from './productSchema.js'

const form = {
  name: 'Monkey D. Luffy',
  description: '',
  card_number: 'OP01-001',
  rarity: 'L',
  category_id: '',
  price_gbp: '5',
  stock_quantity: '1',
  featured: false,
  condition: 'Near Mint',
  variant_label: '',
}

test('new inventory stays private unless publication is explicitly confirmed', () => {
  const payload = buildNewProductPayload(form, '', false)
  assert.equal(payload.status, PRODUCT_STATUS.PRIVATE)
})

test('confirmed publication creates an active public Archive product', () => {
  const payload = buildNewProductPayload(form, '', false, true)
  assert.equal(payload.status, PRODUCT_STATUS.PUBLIC)
})

test('bulk inventory can stay private when publication is not confirmed', () => {
  const payload = buildNewProductPayload({ ...form, is_bulk: true }, '', false)
  assert.equal(payload.status, PRODUCT_STATUS.PRIVATE)
  assert.equal(payload.is_bulk, true)
})

test('confirmed public Bulk Archive publication is active and classified as bulk', () => {
  const payload = buildNewProductPayload({ ...form, is_bulk: true }, '', false, true)
  assert.equal(payload.status, PRODUCT_STATUS.PUBLIC)
  assert.equal(payload.is_bulk, true)
})

test('regular public Archive publication does not classify the product as bulk', () => {
  const payload = buildNewProductPayload({ ...form, is_bulk: false }, '', false, true)
  assert.equal(payload.status, PRODUCT_STATUS.PUBLIC)
  assert.equal(Object.hasOwn(payload, 'is_bulk'), false)
})
