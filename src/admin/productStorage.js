import { supabase } from '../lib/supabase.js'
import { makePhotoFile, prepareCardImage } from './imageTools.js'
import { fetchAllPages } from './storagePagination.js'

export const CARD_IMAGE_BUCKET = 'product-card-images'

export async function ensurePhotoStorageReady() {
  if (!supabase) throw new Error('Supabase is not configured.')

  const { error: tableError } = await supabase
    .from('product_images')
    .select('id')
    .limit(0)
  if (tableError) {
    throw new Error(
      `The product_images table is not available to this administrator: ${tableError.message}`,
    )
  }
}

export async function getProductImagePaths(productId) {
  if (!supabase) throw new Error('Supabase is not configured.')
  try {
    const images = await fetchAllPages(({ limit, offset }) => supabase
      .from('product_images')
      .select('storage_path')
      .eq('product_id', productId)
      .order('id', { ascending: true })
      .range(offset, offset + limit - 1), 1000)
    return images.map((image) => image.storage_path).filter(Boolean)
  } catch (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') return []
    throw new Error(`Could not inspect linked product images: ${error.message || String(error)}`)
  }
}

export async function removeStoredPhotos(paths) {
  if (!supabase || !paths.length) return
  const result = await supabase.storage.from(CARD_IMAGE_BUCKET).remove(paths)
  if (result.error) throw new Error(result.error.message)
}

export async function uploadProductPhotos({ productId, userId, photos, supabaseClient = supabase, prepareImage = prepareCardImage, makeFile = makePhotoFile }) {
  if (!supabaseClient) throw new Error('Supabase is not configured.')
  if (!photos.length) return []

  const storage = supabaseClient.storage.from(CARD_IMAGE_BUCKET)
  const uploadedPaths = []
  let metadataInserted = false
  let imageRecords = []
  let previousProductImageUrl = null
  let productImageUpdateAttempted = false

  try {
    for (let index = 0; index < photos.length; index += 1) {
      const photo = photos[index]
      const compressed = await prepareImage(
        photo.file,
        photo.rotation,
        photo.cropToCard,
      )
      const file = makeFile(compressed, photo.name)
      const path = `${productId}/${photo.role}/${crypto.randomUUID()}.jpg`
      const { error } = await storage.upload(path, file, {
        contentType: 'image/jpeg',
        upsert: false,
        cacheControl: '3600',
      })
      if (error) throw new Error(`Could not upload ${photo.name}: ${error.message}`)

      uploadedPaths.push(path)
      const { data } = storage.getPublicUrl(path)
      imageRecords.push({
        product_id: productId,
        image_url: data.publicUrl,
        storage_path: path,
        role: photo.role,
        sort_order: index,
        uploaded_by: userId,
      })
    }

    const metadataResult = await supabaseClient.from('product_images').insert(imageRecords)
    if (metadataResult.error) {
      throw new Error(`Photographs uploaded but could not be linked to the product: ${metadataResult.error.message}`)
    }
    metadataInserted = true

    const frontImage = imageRecords.find((image) => image.role === 'front')
    if (frontImage) {
      const currentProduct = await supabaseClient
        .from('products')
        .select('id,image_url')
        .eq('id', productId)
        .maybeSingle()
      if (currentProduct.error || !currentProduct.data) {
        throw new Error(`Could not verify the product before updating its front photograph: ${currentProduct.error?.message || 'Product not found'}`)
      }
      previousProductImageUrl = currentProduct.data.image_url ?? null
      productImageUpdateAttempted = true
      const productResult = await supabaseClient
        .from('products')
        .update({
          image_url: frontImage.image_url,
          updated_at: new Date().toISOString(),
        })
        .eq('id', productId)
        .select('id')
        .maybeSingle()
      if (productResult.error || !productResult.data) {
        throw new Error(`Photographs are linked, but the public catalogue image could not be updated: ${productResult.error?.message || 'Product not found'}`)
      }
    }

    return imageRecords
  } catch (error) {
    const cleanupMessages = []
    if (productImageUpdateAttempted) {
      try {
        const restoreResult = await supabaseClient
          .from('products')
          .update({
            image_url: previousProductImageUrl,
            updated_at: new Date().toISOString(),
          })
          .eq('id', productId)
          // Restore only if this upload still owns the front-image value. A
          // concurrent admin edit must not be overwritten by rollback.
          .eq('image_url', imageRecords.find((image) => image.role === 'front')?.image_url)
          .select('id')
          .maybeSingle()
        if (restoreResult.error) cleanupMessages.push(`product image rollback failed: ${restoreResult.error.message}`)
        else if (!restoreResult.data) cleanupMessages.push('product image rollback was not applied (the product may have been deleted or its image changed concurrently)')
      } catch (restoreError) {
        cleanupMessages.push(`product image rollback failed: ${restoreError.message || String(restoreError)}`)
      }
    }
    if (metadataInserted) {
      try {
        const deleteResult = await supabaseClient
          .from('product_images')
          .delete()
          .in('storage_path', uploadedPaths)
        if (deleteResult.error) cleanupMessages.push(`image metadata cleanup failed: ${deleteResult.error.message}`)
      } catch (deleteError) {
        cleanupMessages.push(`image metadata cleanup failed: ${deleteError.message || String(deleteError)}`)
      }
    }
    if (uploadedPaths.length) {
      try {
        const removeResult = await storage.remove(uploadedPaths)
        if (removeResult.error) cleanupMessages.push(`Storage cleanup failed: ${removeResult.error.message}`)
      } catch (removeError) {
        cleanupMessages.push(`Storage cleanup failed: ${removeError.message || String(removeError)}`)
      }
    }
    const cleanup = cleanupMessages.length ? ` (${cleanupMessages.join('; ')})` : ''
    throw new Error(`${error.message}${cleanup}`)
  }
}

export async function removeLocalPhotos(photos) {
  photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl))
}

export async function listLibraryPhotos(userId) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const folder = `${userId}/library`
  const storage = supabase.storage.from(CARD_IMAGE_BUCKET)
  let files
  try {
    files = await fetchAllPages(({ limit, offset }) => storage.list(folder, {
      limit,
      offset,
      sortBy: { column: 'created_at', order: 'desc' },
    }))
  } catch (error) {
    throw new Error(`Could not load the image library: ${error.message || String(error)}`)
  }
  return files.filter((file) => file.name && !file.name.startsWith('.')).map((file) => {
    const path = `${folder}/${file.name}`
    const { data } = storage.getPublicUrl(path)
    return { ...file, path, url: data.publicUrl }
  })
}

export async function uploadLibraryPhotos({ userId, files }) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const storage = supabase.storage.from(CARD_IMAGE_BUCKET)
  const uploaded = []
  try {
    for (const sourceFile of files) {
      const compressed = await prepareCardImage(sourceFile)
      const file = makePhotoFile(compressed, sourceFile.name)
      const path = `${userId}/library/${crypto.randomUUID()}.jpg`
      const result = await storage.upload(path, file, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' })
      if (result.error) throw new Error(`Could not upload ${sourceFile.name}: ${result.error.message}`)
      const { data } = storage.getPublicUrl(path)
      uploaded.push({ path, url: data.publicUrl, name: sourceFile.name })
    }
    return uploaded
  } catch (error) {
    if (uploaded.length) {
      try {
        const cleanup = await storage.remove(uploaded.map((photo) => photo.path))
        if (cleanup.error) throw new Error(cleanup.error.message)
      } catch (cleanupError) {
        throw new Error(`${error.message} (Some uploaded images could not be rolled back: ${cleanupError.message || String(cleanupError)})`)
      }
    }
    throw error
  }
}

export async function deleteLibraryPhoto(path, supabaseClient = supabase) {
  if (!supabaseClient) throw new Error('Supabase is not configured.')
  const result = await supabaseClient.storage.from(CARD_IMAGE_BUCKET).remove([path])
  if (result.error) throw new Error(`Could not delete image: ${result.error.message}`)
}
/**
 * Attach an existing administrator image-library photo to a product without
 * downloading/re-uploading it in the browser. A product-owned copy keeps the
 * stock image working if the administrator later cleans up their library.
 */
export async function attachLibraryPhotoToProduct({ productId, userId, photo, supabaseClient = supabase }) {
  if (!supabaseClient) throw new Error('Supabase is not configured.')
  if (!productId || !userId || !photo?.path) throw new Error('Choose an image from your administrator image library.')
  const expectedFolder = `${userId}/library/`
  if (!String(photo.path).startsWith(expectedFolder)) {
    throw new Error('This image is not in your administrator image library.')
  }

  const storage = supabaseClient.storage.from(CARD_IMAGE_BUCKET)
  const destinationPath = `${productId}/front/${crypto.randomUUID()}.jpg`
  let copied = false
  let metadataInserted = false
  let productImageUpdateAttempted = false
  let previousProductImageUrl = null
  let imageUrl = ''
  try {
    const copyResult = await storage.copy(photo.path, destinationPath)
    if (copyResult.error) throw new Error(`Could not attach the selected library image: ${copyResult.error.message}`)
    copied = true

    const { data } = storage.getPublicUrl(destinationPath)
    imageUrl = data.publicUrl
    const imageRecord = {
      product_id: productId,
      image_url: imageUrl,
      storage_path: destinationPath,
      role: 'front',
      sort_order: 0,
      uploaded_by: userId,
    }
    const metadataResult = await supabaseClient.from('product_images').insert([imageRecord])
    if (metadataResult.error) throw new Error(`Image copied but could not be linked to the product: ${metadataResult.error.message}`)
    metadataInserted = true

    const currentProduct = await supabaseClient
      .from('products')
      .select('id,image_url')
      .eq('id', productId)
      .maybeSingle()
    if (currentProduct.error || !currentProduct.data?.id) {
      throw new Error(`Could not verify the product before changing its main image: ${currentProduct.error?.message || 'Product not found'}`)
    }
    previousProductImageUrl = currentProduct.data.image_url ?? null
    productImageUpdateAttempted = true
    const productResult = await supabaseClient
      .from('products')
      .update({ image_url: imageUrl, updated_at: new Date().toISOString() })
      .eq('id', productId)
      .select('id')
      .maybeSingle()
    if (productResult.error || !productResult.data?.id) {
      throw new Error(`Image is linked but the product's main image could not be updated: ${productResult.error?.message || 'Product not found'}`)
    }
    return imageRecord
  } catch (error) {
    const cleanupMessages = []
    if (productImageUpdateAttempted) {
      try {
        const restoreResult = await supabaseClient
          .from('products')
          .update({ image_url: previousProductImageUrl, updated_at: new Date().toISOString() })
          .eq('id', productId)
          .eq('image_url', imageUrl)
          .select('id')
          .maybeSingle()
        if (restoreResult.error) cleanupMessages.push(`product image rollback failed: ${restoreResult.error.message}`)
        else if (!restoreResult.data) cleanupMessages.push('product image rollback was not applied because the product image changed concurrently')
      } catch (restoreError) {
        cleanupMessages.push(`product image rollback failed: ${restoreError.message || String(restoreError)}`)
      }
    }
    if (metadataInserted) {
      try {
        const result = await supabaseClient.from('product_images').delete().in('storage_path', [destinationPath])
        if (result.error) cleanupMessages.push(`image metadata cleanup failed: ${result.error.message}`)
      } catch (cleanupError) {
        cleanupMessages.push(`image metadata cleanup failed: ${cleanupError.message || String(cleanupError)}`)
      }
    }
    if (copied) {
      try {
        const result = await storage.remove([destinationPath])
        if (result.error) cleanupMessages.push(`copied image cleanup failed: ${result.error.message}`)
      } catch (cleanupError) {
        cleanupMessages.push(`copied image cleanup failed: ${cleanupError.message || String(cleanupError)}`)
      }
    }
    const cleanup = cleanupMessages.length ? ` (${cleanupMessages.join('; ')})` : ''
    throw new Error(`${error.message || String(error)}${cleanup}`)
  }
}
