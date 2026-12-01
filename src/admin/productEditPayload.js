
export function filterInventoryProducts(products = [], query = '', bulkFilter = 'regular', publicationFilter = 'all') {
  const normalizedQuery = String(query || '').trim().toLocaleLowerCase()
  return (products || []).filter((product) => {
    const isBulk = product?.raw?.is_bulk === true
    const isPublished = String(product?.raw?.status || '').trim().toLowerCase() === 'active'
    if (publicationFilter === 'published' && !isPublished) return false
    if (publicationFilter === 'private' && isPublished) return false
    if (bulkFilter === 'regular' && isBulk) return false
    if (bulkFilter === 'bulk' && !isBulk) return false
    if (!normalizedQuery) return true
    return [
      product?.name,
      product?.setName,
      product?.category,
      product?.rarity,
      product?.raw?.card_number,
    ].filter(Boolean).some((value) => String(value).toLocaleLowerCase().includes(normalizedQuery))
  })
}


export async function saveProductBulkCategory(client, productId, nextValue) {
  if (!client) throw new Error('Supabase is not configured.')
  if (!productId) throw new Error('A product ID is required to change its Bulk category.')

  const expectedValue = Boolean(nextValue)
  const result = await client
    .from('products')
    .update({ is_bulk: expectedValue, updated_at: new Date().toISOString() })
    .eq('id', productId)
    .select('id,is_bulk')
    .maybeSingle()

  if (result?.error) throw new Error(result.error.message || 'The database rejected the Bulk category update.')
  if (!result?.data?.id) throw new Error('The Bulk category was not saved. The product was not returned by the database.')
  if (result.data.is_bulk !== expectedValue) {
    throw new Error('The database did not confirm the requested Bulk category. Refresh the inventory and try again.')
  }
  return result.data
}

export function buildProductEditPayload(fields, values, raw = {}, updatedAt = new Date().toISOString()) {
  const payload = {}
  fields.forEach((field) => {
    const value = values[field.key]
    if (field.numeric) {
      // Optional card stats clear to NULL; required price/stock are validated by the editor.
      payload[field.column] = value === '' ? null : Number(value)
    } else if (field.checkbox) {
      payload[field.column] = Boolean(value)
    } else if ((field.select || field.options) && value === '') {
      payload[field.column] = null
    } else if (typeof value === 'string' && value.trim() === '' && !field.required) {
      // Empty optional text fields are explicitly cleared in the database.
      payload[field.column] = null
    } else {
      payload[field.column] = value
    }
  })
  if ('updated_at' in raw) payload.updated_at = updatedAt
  return payload
}

export function parseInventoryStockUpdate(values = {}, raw = {}) {
  const quantityValue = values.stock ?? raw.stock_quantity
  const priceValue = values.price ?? raw.price
  if (quantityValue === '' || priceValue === '') return null
  const quantity = Number(quantityValue)
  const price = Number(priceValue)
  if (!Number.isInteger(quantity) || quantity < 0 || !Number.isFinite(price) || price < 0) return null
  return { stock_quantity: quantity, price }
}


export function productDeleteFailure(result) {
  if (result?.error) return result.error.message || 'The database rejected the product deletion.'
  if (!result?.data?.id) return 'Product was not found or deletion was not permitted.'
  return ''
}

export function productUpdateFailure(result) {
  if (result?.error) return result.error.message || 'The database rejected the product update.'
  if (!result?.data?.id) return 'Product was not found or the update was not permitted.'
  return ''
}

/**
 * Prepare catalogue values for review in the existing product editor.
 * Only fills fields that are blank on the stored product. Catalogue identity
 * metadata is returned separately so it can be saved with the reviewed edits.
 */
export function buildCatalogueReviewDraft(raw = {}, details = {}, setId = '', categoryId = '') {
  const fieldMap = {
    name: details.name,
    card_number: details.card_number,
    rarity: details.rarity,
    color: details.color,
    power: details.power,
    cost: details.cost,
    card_type: details.card_type,
    effect_text: details.effect_text,
    language: details.language,
    classification: details.classification,
    counter: details.counter,
    trigger_text: details.trigger_text,
    attributes: details.attributes,
    variant_label: details.variant_label,
    set_id: setId,
    category_id: categoryId,
  }
  const values = {}
  const payload = {}
  for (const [column, value] of Object.entries(fieldMap)) {
    const current = raw[column]
    const isBlank = current === null || current === undefined || String(current).trim() === ''
    if (!isBlank || value === null || value === undefined || String(value).trim() === '') continue
    values[column] = ['power', 'cost', 'counter'].includes(column) ? String(value) : String(value)
  }

  const identityMap = {
    catalogue_match_id: details.catalogue_match_id,
    catalogue_printing_key: details.catalogue_printing_key,
    catalogue_reference_image_url: details.catalogue_reference_image_url,
    catalogue_reference_image_source: details.catalogue_reference_image_source,
    reference_image_url: details.reference_image_url,
    reference_printing_key: details.reference_printing_key,
    reference_match_id: details.catalogue_match_id,
    reference_image_source: details.catalogue_reference_image_source,
  }
  for (const [column, value] of Object.entries(identityMap)) {
    const current = raw[column]
    const isBlank = current === null || current === undefined || String(current).trim() === ''
    if (column in raw && isBlank && value !== null && value !== undefined && String(value).trim() !== '') {
      payload[column] = value
    }
  }
  return { values, payload }
}
