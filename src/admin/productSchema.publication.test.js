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
