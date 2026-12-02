import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, PackagePlus, RotateCcw, Save, Search } from 'lucide-react'
import { CARD_FIELDS } from './cardParser'
import {
  attachLibraryPhotoToProduct,
  ensurePhotoStorageReady,
  listLibraryPhotos,
  uploadProductPhotos,
} from './productStorage'
import { buildNewProductPayload, buildQuickAddFieldUpdate, classifyPrintingDuplicate, EXTENDED_CARD_COLUMNS, resolveSetIdForCode } from './productSchema'
import { supabase } from '../lib/supabase'
import { findCatalogueSearchMatches, catalogueMatchToForm, saveCatalogueOverride } from './cardCatalogue'
import CatalogueMatchCard from './CatalogueMatchCard'
import CatalogueLanguageButtons from './CatalogueLanguageButtons'
import PhotoStudio from './PhotoStudio'
import ArchivePublicationControl from './ArchivePublicationControl'

const initialProduct = () => ({
  name: '',
  description: '',
  card_number: '',
  set_code: '',
  rarity: '',
  color: '',
  power: '',
  cost: '',
  card_type: '',
  effect_text: '',
  counter: '',
  trigger_text: '',
  attributes: '',
  language: '',
  classification: '',
  condition: 'Near Mint',
  price_gbp: '',
  stock_quantity: '1',
  category_id: '',
  set_id: '',
  variant_label: '',
  catalogue_match_id: '',
  catalogue_printing_key: '',
  catalogue_reference_image_url: '',
  catalogue_reference_image_source: '',
  reference_image_url: '',
  reference_printing_key: '',
  featured: false,
  is_bulk: false,
})

const scannedValues = (fields) =>
  Object.fromEntries(
    [
      ...CARD_FIELDS.map(([key]) => [key, fields?.[key]?.value || '']),
      ['counter', fields?.counter?.value || ''],
      ['trigger_text', fields?.trigger_text?.value || ''],
      ['attributes', fields?.attributes?.value || ''],
      ['variant_label', fields?.variant_label?.value || ''],
      ['catalogue_match_id', fields?.catalogue_match_id?.value || ''],
      ['catalogue_printing_key', fields?.catalogue_printing_key?.value || ''],
      ['catalogue_reference_image_url', fields?.catalogue_reference_image_url?.value || ''],
      ['catalogue_reference_image_source', fields?.catalogue_reference_image_source?.value || ''],
      ['reference_image_url', fields?.reference_image_url?.value || ''],
      ['reference_printing_key', fields?.reference_printing_key?.value || ''],
    ],
  )

const rarityOptions = [
  'Leader',
  'Common',
  'Uncommon',
  'Rare',
  'Super Rare',
  'Secret Rare',
  'Special',
  'Treasure Rare',
  'Promo',
  'C', 'UC', 'R', 'SR', 'SEC', 'L', 'P', 'SP', 'TR', 'DON',
]
const languageOptions = ['English', 'Japanese', 'Chinese', 'Korean']
export default function QuickAddPanel({
  products,
  categories,
  sets,
  photos,
  scanFields,
  user,
  onSaved,
  onResetScan,
  onPhotosChange,
}) {
  const [form, setForm] = useState(() => {
    const extracted = scannedValues(scanFields)
    const matchingSet = sets.find(
      (set) => String(set.code || '').toUpperCase() === String(extracted.set_code || '').toUpperCase(),
    )
    const matchingCategory = categories.find(
      (category) => String(category.name || '').trim().toLowerCase() === String(extracted.card_type || '').trim().toLowerCase(),
    )
    return {
      ...initialProduct(),
      ...extracted,
      category_id: matchingCategory?.id || '',
      set_id: matchingSet?.id || resolveSetIdForCode(sets, extracted.set_code),
    }
  })
  const hasCatalogueReferenceImage = Boolean(form.catalogue_reference_image_url || form.reference_image_url)
  const catalogueReferenceImageUrl = form.catalogue_reference_image_url || form.reference_image_url || ''
  const [imageChoice, setImageChoice] = useState(() => (
    scanFields?.catalogue_reference_image_url?.value || scanFields?.reference_image_url?.value ? 'sample' : 'own'
  ))
  const showOwnPhotoUpload = imageChoice === 'own' || (imageChoice === 'sample' && photos.length > 0)
  const [bulkCategoryReady, setBulkCategoryReady] = useState(false)
  useEffect(() => {
    let active = true
    if (!supabase) return () => { active = false }
    supabase.from('products').select('is_bulk').limit(0)
      .then(({ error: schemaError }) => {
        if (active) setBulkCategoryReady(!schemaError)
      })
      .catch(() => {
        if (active) setBulkCategoryReady(false)
      })
    return () => { active = false }
  }, [])

  const [postToArchive, setPostToArchive] = useState(false)
  const [postToBulkArchive, setPostToBulkArchive] = useState(false)
  const [busy, setBusy] = useState(false)
  const submitLock = useRef(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [duplicateMatches, setDuplicateMatches] = useState([])
  const [allowVariant, setAllowVariant] = useState(false)
  const [partialProductId, setPartialProductId] = useState('')
  const [catalogueMatches, setCatalogueMatches] = useState([])
  const [catalogueLoading, setCatalogueLoading] = useState(false)
  const [catalogueError, setCatalogueError] = useState('')
  const [catalogueSearchNotice, setCatalogueSearchNotice] = useState('')
  const [librarySaving, setLibrarySaving] = useState(false)
  const [libraryPhotos, setLibraryPhotos] = useState([])
  const [libraryPhotosLoading, setLibraryPhotosLoading] = useState(false)
  const [libraryPhotosLoaded, setLibraryPhotosLoaded] = useState(false)
  const [libraryPhotosError, setLibraryPhotosError] = useState('')
  const libraryPhotosRequest = useRef(false)
  const [selectedLibraryPhotoPath, setSelectedLibraryPhotoPath] = useState('')
  const selectedLibraryPhoto = libraryPhotos.find((photo) => photo.path === selectedLibraryPhotoPath) || null
  useEffect(() => {
    if (imageChoice !== 'library' || libraryPhotosLoaded || libraryPhotosRequest.current) return
    libraryPhotosRequest.current = true
    setLibraryPhotosLoading(true)
    setLibraryPhotosError('')
    listLibraryPhotos(user?.id)
      .then((photosInLibrary) => {
        setLibraryPhotos(photosInLibrary)
        if (!photosInLibrary.length) setLibraryPhotosError('Your administrator image library is empty. Upload photographs in Admin → Image Library first.')
      })
      .catch((loadError) => {
        setLibraryPhotosError(loadError.message || 'Could not load your saved image library.')
      })
      .finally(() => {
        setLibraryPhotosLoading(false)
        setLibraryPhotosLoaded(true)
      })
  }, [imageChoice, libraryPhotosLoaded, user?.id])

  const setField = (field, value) => {
    setForm((current) => buildQuickAddFieldUpdate(current, field, value, sets))
    // Any change to the candidate card invalidates a prior manual duplicate
    // confirmation. Require the administrator to review the new match again.
    setAllowVariant(false)
    setDuplicateMatches([])
    setError('')
    setSuccess('')
    // Do not change the selected image when editing card metadata. The
    // catalogue SAMPLE reference remains selected unless the administrator
    // explicitly chooses their own card photograph below.
  }

  const lookupCard = async () => {
    const cardNumberQuery = form.card_number.trim()
    const nameQuery = form.name.trim()
    if (!cardNumberQuery && !nameQuery) return
    setCatalogueLoading(true)
    setCatalogueError('')
    setCatalogueSearchNotice('')
    setCatalogueMatches([])
    try {
      const looksLikeCardNumber = (value) => /^(?:(?:OP|EB|ST|PRB)-?\d{1,2}|P)-?\d{3}/i.test(String(value || '').replace(/\s+/g, ''))
      const numberInName = looksLikeCardNumber(nameQuery)
      const mismatchedNumberFields = numberInName && cardNumberQuery
        && String(nameQuery).replace(/[^a-z0-9]/gi, '').toUpperCase() !== String(cardNumberQuery).replace(/[^a-z0-9]/gi, '').toUpperCase()
      const queries = []
      if (cardNumberQuery) queries.push(cardNumberQuery)
      if (nameQuery && (!cardNumberQuery || mismatchedNumberFields || !looksLikeCardNumber(cardNumberQuery))) queries.push(nameQuery)
      const uniqueQueries = [...new Set(queries)]
      const resultGroups = await Promise.all(uniqueQueries.map((query) => findCatalogueSearchMatches(query)))
      const matches = [...new Map(resultGroups.flat().map((match) => [match.id, match])).values()]
      setCatalogueMatches(matches)
      if (mismatchedNumberFields) {
        setCatalogueSearchNotice('The card name field also looks like a card number and differs from the Card number field. Results include both numbers; check the card number and image before using a match.')
      } else if (!matches.length) {
        setCatalogueError('No catalogue match was found by card number or name. Check the spelling or number, or enter the details manually.')
      } else {
        setCatalogueSearchNotice('Check the card number, language, set and printing against your physical card before using a result.')
      }
    } catch (lookupError) {
      setCatalogueError(lookupError.message || 'Card lookup could not complete.')
    } finally {
      setCatalogueLoading(false)
    }
  }

  const applyCatalogueMatch = (match) => {
    const details = catalogueMatchToForm(match)
    const matchingSetId = resolveSetIdForCode(sets, match.setCode)
    const matchingCategory = categories.find((category) => String(category.name || '').toLowerCase() === String(match.category || '').toLowerCase())
    setForm((current) => ({
      ...current,
      ...details,
      // Never carry the previous set selection onto a catalogue match for a
      // different/unrecognised set code. That could silently assign the card
      // to the wrong set when saving.
      set_id: matchingSetId || (match.setCode ? '' : current.set_id),
      category_id: matchingCategory?.id || current.category_id,
    }))
    setAllowVariant(false)
    setDuplicateMatches([])
    setCatalogueMatches([])
    setImageChoice(details.catalogue_reference_image_url || details.reference_image_url ? 'sample' : 'own')
    setSuccess('Reference details filled in. Check the information against your physical card.')
  }


  const saveCurrentCardToLibrary = async () => {
    setLibrarySaving(true)
    setError('')
    setSuccess('')
    try {
      await saveCatalogueOverride({ form, userId: user?.id })
      setSuccess('Card details saved to the shared catalogue. They will be reused in future lookups and imports.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setLibrarySaving(false)
    }
  }

  const inferredSetId = form.set_id || resolveSetIdForCode(sets, form.set_code)
  const orderedSets = [...sets].sort((a, b) => String(a.name || a.code || '').localeCompare(String(b.name || b.code || '')))

  const checkDuplicates = async (setId, includeVariantMetadata) => {
    if (!form.card_number.trim()) return []
    const buildQuery = () => {
      let query = supabase
        .from('products')
        .select(`id,name,card_number,set_id${includeVariantMetadata ? ',variant_label,language,catalogue_match_id,catalogue_printing_key' : ''}`)
        .eq('card_number', form.card_number.trim())
        .order('id', { ascending: true })
      return setId ? query.eq('set_id', setId) : query.is('set_id', null)
    }
    // Paginate rather than silently inspecting only the first 50 rows. A large
    // inventory must not hide an exact duplicate later in the result set.
    const pageSize = 1000
    let offset = 0
    const data = []
    while (true) {
      const { data: page, error: queryError } = await buildQuery().range(offset, offset + pageSize - 1)
      if (queryError) {
        throw new Error(
          `Could not check the card number and set code for duplicates: ${queryError.message}`,
        )
      }
      data.push(...(page || []))
      if (!page || page.length < pageSize) break
      offset += pageSize
    }
    return data.map((row) => ({
      id: row.id,
      name: row.name || '',
      card_number: row.card_number,
      set_id: row.set_id,
      set_code: sets.find((set) => String(set.id) === String(row.set_id))?.code || '',
      variant_label: row.variant_label || '',
      language: row.language || '',
      catalogue_match_id: row.catalogue_match_id || '',
      catalogue_printing_key: row.catalogue_printing_key || '',
    }))
  }

  const savePhotosForProduct = async (productId, photoBatch = photos) => {
    if (!photoBatch.length) return
    await uploadProductPhotos({
      productId,
      userId: user.id,
      photos: photoBatch,
    })
  }

  const submit = async (event) => {
    event.preventDefault()
    if (!supabase || !user) {
      setError('Sign in with an authorised administrator account to add inventory.')
      return
    }
    if (!form.name.trim()) {
      setError('Card name is required.')
      return
    }
    if (!Number.isFinite(Number(form.price_gbp)) || Number(form.price_gbp) < 0) {
      setError('Enter a valid selling price in GBP.')
      return
    }
    if (!Number.isInteger(Number(form.stock_quantity)) || Number(form.stock_quantity) < 0) {
      setError('Quantity must be a whole number of zero or more.')
      return
    }

    const usesOwnPhotographs = imageChoice === 'own'
    const usesLibraryPhotograph = imageChoice === 'library'
    const photosForThisProduct = usesOwnPhotographs ? photos : []
    if (hasCatalogueReferenceImage && imageChoice === 'sample' && photos.length > 0) {
      setError('Your own photographs are still queued. Remove them in Photo Review or choose “My own card photo” before saving with the SAMPLE reference image.')
      return
    }
    if (usesLibraryPhotograph && !selectedLibraryPhoto) {
      setError('Choose a photograph from your administrator image library before saving.')
      return
    }
    if (usesLibraryPhotograph && photos.length > 0) {
      setError('Your own photographs are still queued. Clear them or choose “My own card photograph” before using a saved library image.')
      return
    }
    if (usesOwnPhotographs && hasCatalogueReferenceImage && !photos.some((photo) => photo.role === 'front')) {
      setError('Choose “My own card photo” only after adding a Card front photograph. You can switch back to the SAMPLE reference image instead.')
      return
    }

    if (submitLock.current) return
    submitLock.current = true
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      if (partialProductId) {
        if (usesLibraryPhotograph && selectedLibraryPhoto) {
          await attachLibraryPhotoToProduct({ productId: partialProductId, userId: user.id, photo: selectedLibraryPhoto })
          setSuccess('Saved image linked to the existing product. The form is reset to prevent creating a duplicate product.')
          setPartialProductId('')
          setForm(initialProduct())
          setDuplicateMatches([])
          setAllowVariant(false)
          onSaved({ uploadedPhotoIds: [] })
          return
        }
        if (!photosForThisProduct.length) {
          throw new Error('The product was already created. Choose “My own card photo” and keep the front photograph queued to retry its upload.')
        }
        await savePhotosForProduct(partialProductId, photosForThisProduct)
        setSuccess(`Photographs linked to the saved product ${partialProductId}. The form is reset to prevent creating a duplicate product.`)
        setPartialProductId('')
        setForm(initialProduct())
        setDuplicateMatches([])
        setAllowVariant(false)
        onSaved({ uploadedPhotoIds: photosForThisProduct.map((photo) => photo.id) })
        return
      }

      const selectedSet = sets.find((set) => String(set.id) === String(form.set_id))
      let setFromCodeId = resolveSetIdForCode(sets, form.set_code)
      // The in-memory sets list can be stale after sets are imported/added in
      // another admin tab. Recheck the connected database before rejecting a
      // valid set code.
      if (form.set_code.trim() && !selectedSet?.id && !setFromCodeId) {
        const { data: matchingRows, error: setLookupError } = await supabase
          .from('sets')
          .select('id,code')
          .ilike('code', form.set_code.trim())
          .limit(10)
        if (setLookupError) {
          throw new Error(`Could not verify set code "${form.set_code}": ${setLookupError.message}`)
        }
        const normalizedCode = String(form.set_code).toUpperCase().replace(/[^A-Z0-9]/g, '')
        const exactRows = (matchingRows || []).filter((set) =>
          String(set.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '') === normalizedCode,
        )
        if (exactRows.length === 1) {
          setFromCodeId = exactRows[0].id
        } else if (exactRows.length > 1) {
          throw new Error(`More than one set matches "${form.set_code}". Please resolve the duplicate set entries before saving.`)
        }
      }
      const resolvedSetId = selectedSet?.id || setFromCodeId
      if (form.set_code.trim() && !resolvedSetId) {
        throw new Error(`Set "${form.set_code}" is not present in the connected database. Add/import that set under Collections and Sets, then retry. No product was saved.`)
      }

      const optionalValues = {
        color: form.color.trim() || null,
        power: form.power === '' ? null : Number(form.power),
        cost: form.cost === '' ? null : Number(form.cost),
        card_type: form.card_type.trim() || null,
        effect_text: form.effect_text.trim() || null,
        counter: form.counter === '' ? null : Number(form.counter),
        trigger_text: form.trigger_text.trim() || null,
        attributes: form.attributes.trim() || null,
        language: form.language.trim() || null,
        classification: form.classification.trim() || null,
        variant_label: form.variant_label.trim() || null,
        catalogue_match_id: form.catalogue_match_id.trim() || null,
        catalogue_printing_key: form.catalogue_printing_key.trim() || null,
        catalogue_reference_image_url: form.catalogue_reference_image_url.trim() || null,
        catalogue_reference_image_source: form.catalogue_reference_image_source.trim() || null,
      }
      const hasExtendedValues = Object.values(optionalValues).some((value) => value !== null)
      let extendedColumnsReady = false
      if (hasExtendedValues) {
        const schemaCheck = await supabase
          .from('products')
          .select(EXTENDED_CARD_COLUMNS.join(','))
          .limit(0)
        if (schemaCheck.error) {
          throw new Error(`Card detail columns are not available in products. No product was saved. Review the proposed schema migration first: ${schemaCheck.error.message}`)
        }
        extendedColumnsReady = true
      }

      const existingProducts = await checkDuplicates(resolvedSetId, extendedColumnsReady)
      const candidatePrinting = {
        catalogue_match_id: form.catalogue_match_id,
        catalogue_printing_key: form.catalogue_printing_key,
        language: form.language,
        variant_label: form.variant_label,
      }
      const matches = existingProducts
        .map((product) => ({ ...product, matchType: classifyPrintingDuplicate(product, candidatePrinting) }))
        .filter((product) => product.matchType !== 'distinct')
      const exactMatches = matches.filter((product) => product.matchType === 'exact')
      const possibleMatches = matches.filter((product) => product.matchType === 'possible')
      setDuplicateMatches(matches)
      if (exactMatches.length) {
        throw new Error('This exact catalogue printing is already in your inventory. Open the existing product to update its quantity, price or photographs instead of creating a duplicate.')
      }
      if (possibleMatches.length && !allowVariant) {
        setError('A product with this card number and set may already exist, but its exact printing identity is not recorded. Check the existing entry before confirming this is a separate printing.')
        return
      }
      if (possibleMatches.length && allowVariant && !form.variant_label.trim()) {
        throw new Error('Enter a variant label before saving a possible duplicate as a separate printing.')
      }
      if (possibleMatches.length && allowVariant && !extendedColumnsReady) {
        const schemaCheck = await supabase
          .from('products')
          .select('variant_label')
          .limit(0)
        if (schemaCheck.error) {
          throw new Error(`Variant labels require the reviewed products migration. No product was saved: ${schemaCheck.error.message}`)
        }
        extendedColumnsReady = true
      }

      if (photosForThisProduct.length) await ensurePhotoStorageReady()
      const payload = buildNewProductPayload(
        { ...form, is_bulk: postToBulkArchive || form.is_bulk },
        resolvedSetId,
        extendedColumnsReady,
        postToArchive || postToBulkArchive,
      )
      // The payload already contains its UUID. Do not request the inserted
      // row back: INSERT ... RETURNING unnecessarily requires the new row to
      // pass a SELECT policy as well as the INSERT policy.
      const result = await supabase
        .from('products')
        .insert(payload)
      if (result.error) {
        throw new Error(`Product was not saved: ${result.error.message}`)
      }

      const createdProductId = payload.id
      if (usesLibraryPhotograph && selectedLibraryPhoto) {
        try {
          await attachLibraryPhotoToProduct({ productId: createdProductId, userId: user.id, photo: selectedLibraryPhoto })
        } catch (photoError) {
          setPartialProductId(createdProductId)
          setError('Product ' + createdProductId + ' was saved, but the selected library image was not linked: ' + photoError.message + '. Keep this form open and retry the image linking to avoid creating a duplicate product.')
          return
        }
      }
      if (photosForThisProduct.length) {
        try {
          await savePhotosForProduct(createdProductId, photosForThisProduct)
        } catch (photoError) {
          setPartialProductId(createdProductId)
          setError(`Product ${createdProductId} was saved, but its photographs were not fully linked: ${photoError.message}. Keep this form open and retry the photo upload to avoid creating a duplicate product.`)
          return
        }
      }

      setForm(initialProduct())
      setPostToArchive(false)
      setPostToBulkArchive(false)
      setDuplicateMatches([])
      setAllowVariant(false)
      setSuccess(postToBulkArchive
        ? '✓ Card published to the public Archive and saved in Bulk inventory. Select “Bulk only” to find it.'
        : form.is_bulk
          ? '✓ Product and stock saved in Bulk inventory. Select “Bulk only” to find it.'
          : '✓ Product and stock saved in Regular inventory.')
      onSaved({ uploadedPhotoIds: photosForThisProduct.map((photo) => photo.id) })
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      submitLock.current = false
      setBusy(false)
    }
  }

  const resetManual = () => {
    setForm(initialProduct())
    setPostToArchive(false)
    setPostToBulkArchive(false)
    setError('')
    setSuccess('')
    setDuplicateMatches([])
    setAllowVariant(false)
    setPartialProductId('')
    setImageChoice('own')
    onResetScan()
  }

  return (
    <section className="quick-add-panel">
      <div className="admin-section-heading">
        <div>
          <p className="eyebrow"><PackagePlus size={14} /> QUICK ADD INVENTORY</p>
          <h2>One card.<br /><em>One clean record.</em></h2>
          <p>Use scanner results or enter a card manually. Every value remains editable before saving.</p>
          {form.catalogue_match_id && <p className="admin-muted">Prefilled from the Card reference library. Check the language, card number, release set and printing before adding stock.</p>}
          {!bulkCategoryReady && <p className="admin-muted">Bulk classification becomes available after the product-bulk-category database migration is applied to this project.</p>}
          {form.is_bulk && <p className="quick-add-bulk-confirmation" role="status"><Check size={13} /> This new card will be saved in Bulk inventory.</p>}
        </div>
        <div className="quick-add-heading-actions">
          <button
            className={form.is_bulk ? 'button button--gold' : 'button button--outline'}
            type="button"
            aria-pressed={Boolean(form.is_bulk)}
            disabled={busy || !bulkCategoryReady}
            title={bulkCategoryReady ? '' : 'Apply the Bulk category database migration to enable this action.'}
            onClick={() => {
              setForm((current) => ({ ...current, is_bulk: !current.is_bulk }))
              setPostToArchive(false)
              setPostToBulkArchive(false)
            }}
          >
            <span className={form.is_bulk ? 'bulk-check-block is-checked' : 'bulk-check-block'} aria-hidden="true">
              {form.is_bulk ? <Check size={12} /> : <PackagePlus size={12} />}
            </span>
            {form.is_bulk ? 'Added to bulk · Click to remove' : 'Add to bulk'}
          </button>
          <button className="button button--outline" type="button" onClick={resetManual}>
            <RotateCcw size={14} /> Manual entry
          </button>
        </div>
      </div>

      {error && <div className="error-notice"><AlertCircle size={16} /><span>{error}</span></div>}
      {success && <div className="success-notice"><Check size={16} /><span>{success}</span></div>}

      {duplicateMatches.length > 0 && (
        <div className="duplicate-warning">
          <div className="duplicate-warning__heading"><Search size={16} /><strong>Existing products with this card number and set</strong></div>
          {duplicateMatches.map((product) => (
            <p key={product.id}>{product.name || 'Unnamed product'} · {product.card_number} · {product.set_code} · {product.variant_label || 'No variant label'} · {product.language || 'Language unknown'} · {product.matchType === 'exact' ? 'Exact printing' : 'Identity needs checking'} · ID {product.id}</p>
          ))}
          {duplicateMatches.some((product) => product.matchType === 'possible') && <label className="check-field"><input type="checkbox" checked={allowVariant} onChange={(event) => setAllowVariant(event.target.checked)} /><span>I checked the existing entry; this is a separate printing. Save it separately.</span></label>}
        </div>
      )}

      <form className="quick-add-form" onSubmit={submit}>
        <div className="form-grid">
          <div className="form-field form-field--wide"><span>Card name / character *</span><input required value={form.name} onChange={(event) => setField('name', event.target.value)} placeholder="e.g. Monkey D. Luffy" /><CatalogueLanguageButtons cardNumber={form.card_number} fieldKey="name" onApply={(value) => setForm((current) => ({ ...current, name: value }))} /></div>
          <label className="form-field"><span>Card number</span><input value={form.card_number} onChange={(event) => setField('card_number', event.target.value)} placeholder="OP05-119" /></label>
          <div className="form-field form-field--wide catalogue-lookup-control">
            <button className="button button--outline" type="button" disabled={(!form.card_number.trim() && !form.name.trim()) || catalogueLoading} onClick={lookupCard}>
              <Search size={14} /> {catalogueLoading ? 'Searching card numbers and names…' : 'Look up by card number or name'}
            </button>
            <small>Search the card number or character name. Reference artwork is separate from your uploaded stock photographs; check language and printing before applying.</small>
            {catalogueSearchNotice && <span className="admin-muted">{catalogueSearchNotice}</span>}
            {form.card_number.trim() && form.name.trim() && (
              <button className="text-button" type="button" disabled={librarySaving} onClick={saveCurrentCardToLibrary}>
                {librarySaving ? 'Saving to shared library…' : 'Save these details to the shared card library'}
              </button>
            )}
            {catalogueError && <span className="form-error">{catalogueError}</span>}
            {catalogueMatches.map((match) => (
              <CatalogueMatchCard key={match.id} match={match} onUseDetails={() => applyCatalogueMatch(match)} useLabel="Use this printing" />
            ))}
          </div>
          <label className="form-field"><span>Set code</span><input value={form.set_code} onChange={(event) => setField('set_code', event.target.value)} placeholder="OP05" /><small>Enter a code, or choose the exact set from the list beside it.</small></label>
          <label className="form-field"><span>Choose collection / set manually</span><select value={inferredSetId} onChange={(event) => { const selected = orderedSets.find((set) => String(set.id) === event.target.value); setForm((current) => ({ ...buildQuickAddFieldUpdate(current, 'set_code', selected?.code || '', sets), set_id: event.target.value })); setAllowVariant(false); setDuplicateMatches([]); setError(''); setSuccess('') }}><option value="">Choose a set from Collections and Sets</option>{orderedSets.map((set) => <option value={set.id} key={set.id}>{set.name || 'Unnamed set'}{set.code ? ` · ${set.code}` : ''}</option>)}</select><small>This list comes directly from Admin → Collections and Sets. Selecting a row sets its exact database ID, even if its display name and code differ.</small></label>
          <label className="form-field"><span>Rarity</span><select value={form.rarity} onChange={(event) => setField('rarity', event.target.value)}><option value="">Choose rarity</option>{[...new Set([...rarityOptions, ...products.map((product) => product.rarity).filter(Boolean)])].map((rarity) => <option key={rarity}>{rarity}</option>)}</select></label>
          <label className="form-field"><span>Colour</span><input value={form.color} onChange={(event) => setField('color', event.target.value)} placeholder="Red" /></label>
          <label className="form-field"><span>Power</span><input inputMode="numeric" value={form.power} onChange={(event) => setField('power', event.target.value.replace(/[^\d]/g, ''))} placeholder="5000" /></label>
          <label className="form-field"><span>Cost</span><input inputMode="numeric" value={form.cost} onChange={(event) => setField('cost', event.target.value.replace(/[^\d]/g, ''))} placeholder="5" /></label>
          <label className="form-field"><span>Card type</span><input value={form.card_type} onChange={(event) => setField('card_type', event.target.value)} placeholder="Character" /></label>
          <div className="form-field"><span>Classification</span><input value={form.classification} onChange={(event) => setField('classification', event.target.value)} placeholder="Character / Leader" /><CatalogueLanguageButtons cardNumber={form.card_number} fieldKey="classification" onApply={(value) => setForm((current) => ({ ...current, classification: value }))} /></div>
          <label className="form-field"><span>Language</span><select value={form.language} onChange={(event) => setField('language', event.target.value)}><option value="">Choose language</option>{languageOptions.map((language) => <option key={language}>{language}</option>)}</select></label>
          <label className="form-field"><span>Condition</span><select value={form.condition} onChange={(event) => setField('condition', event.target.value)}><option>Near Mint</option><option>Lightly Played</option><option>Moderately Played</option><option>Heavily Played</option><option>Damaged</option></select></label>
          <label className="form-field"><span>Category</span><select value={form.category_id} onChange={(event) => setField('category_id', event.target.value)}><option value="">Choose category</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>

          <label className="form-field"><span>Variant label</span><input value={form.variant_label} onChange={(event) => setField('variant_label', event.target.value)} placeholder="Parallel / alternate art, if applicable" /></label>
          <label className="check-field"><input type="checkbox" checked={form.featured} onChange={(event) => setField('featured', event.target.checked)} /><span>Feature this product on the homepage</span></label>
          <label className="form-field form-field--wide"><span>Product description</span><textarea rows="3" value={form.description} onChange={(event) => setField('description', event.target.value)} /></label>
          <div className="form-field form-field--wide"><span>Card effect / text</span><textarea rows="4" value={form.effect_text} onChange={(event) => setField('effect_text', event.target.value)} placeholder="Enter only text verified from the card." /><CatalogueLanguageButtons cardNumber={form.card_number} fieldKey="effect_text" onApply={(value) => setForm((current) => ({ ...current, effect_text: value }))} /></div>
          <label className="form-field"><span>Counter</span><input inputMode="numeric" value={form.counter} onChange={(event) => setField('counter', event.target.value.replace(/[^\d]/g, ''))} placeholder="1000" /></label>
          <label className="form-field"><span>Attributes</span><input value={form.attributes} onChange={(event) => setField('attributes', event.target.value)} placeholder="Slash / ..." /></label>
          <label className="form-field form-field--wide"><span>Trigger</span><textarea rows="2" value={form.trigger_text} onChange={(event) => setField('trigger_text', event.target.value)} placeholder="Trigger text, if any." /></label>
          <label className="form-field"><span>Selling price · GBP *</span><div className="price-input"><span>£</span><input required type="number" min="0" step="0.01" value={form.price_gbp} onChange={(event) => setField('price_gbp', event.target.value)} placeholder="0.00" /></div></label>
          <label className="form-field"><span>Quantity *</span><input required type="number" min="0" step="1" value={form.stock_quantity} onChange={(event) => setField('stock_quantity', event.target.value)} /></label>
        </div>
        <section className="quick-add-image-choice" aria-labelledby="quick-add-image-choice-title">
            <div className="admin-view-heading">
              <div>
                <p className="eyebrow">STOCK IMAGE CHOICE</p>
                <h3 id="quick-add-image-choice-title">Which image should the Archive show?</h3>
                <p className="admin-muted">Choose the catalogue sample, take a new photograph, or reuse an image already saved in your administrator image library.</p>
              </div>
            </div>
            <div className="quick-add-image-choice__options">
              <label className={imageChoice === 'sample' ? 'quick-add-image-choice__option is-selected' : 'quick-add-image-choice__option'}>
                <input
                  type="radio"
                  name="quick-add-image-choice"
                  value="sample"
                  checked={imageChoice === 'sample'}
                  disabled={Boolean(partialProductId) || !catalogueReferenceImageUrl}
                  onChange={() => setImageChoice('sample')}
                />
                <span><strong>Use catalogue SAMPLE image</strong><small>Use the reference artwork shown in the library. The SAMPLE watermark stays visible.</small></span>
              </label>
              <label className={imageChoice === 'own' ? 'quick-add-image-choice__option is-selected' : 'quick-add-image-choice__option'}>
                <input
                  type="radio"
                  name="quick-add-image-choice"
                  value="own"
                  checked={imageChoice === 'own'}
                  disabled={Boolean(partialProductId)}
                  onChange={() => setImageChoice('own')}
                />
                <span><strong>Use my own card photograph</strong><small>Upload or capture the physical card. Your front photo becomes the stock image.</small></span>
              </label>
              <label className={imageChoice === 'library' ? 'quick-add-image-choice__option is-selected' : 'quick-add-image-choice__option'}>
                <input type="radio" name="quick-add-image-choice" value="library" checked={imageChoice === 'library'} disabled={Boolean(partialProductId)} onChange={() => setImageChoice('library')} />
                <span><strong>Choose from my image library</strong><small>Reuse a photograph already uploaded to Admin → Image Library.</small></span>
              </label>
            </div>
            {imageChoice === 'library' && (
              <div className="quick-add-library-picker">
                {libraryPhotosLoading && <p className="admin-muted">Loading saved photographs…</p>}
                {libraryPhotosError && <p className="form-error" role="alert">{libraryPhotosError}</p>}
                {libraryPhotos.length > 0 && (
                  <div className="quick-add-library-picker__grid">
                    {libraryPhotos.map((photo) => (
                      <button className={selectedLibraryPhotoPath === photo.path ? 'quick-add-library-picker__item is-selected' : 'quick-add-library-picker__item'} type="button" key={photo.path} aria-pressed={selectedLibraryPhotoPath === photo.path} onClick={() => setSelectedLibraryPhotoPath(photo.path)}>
                        <img src={photo.url} alt={photo.name || 'Saved card photograph'} loading="lazy" />
                        <span>{photo.name || 'Saved card photograph'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {imageChoice === 'sample' && catalogueReferenceImageUrl && (
              <div className="quick-add-image-choice__preview">
                <img src={catalogueReferenceImageUrl} alt={form.name + ' catalogue reference with SAMPLE watermark'} loading="lazy" />
                <p><strong>Catalogue reference selected.</strong> The reference artwork is stored separately from uploaded stock photographs.</p>
              </div>
            )}
            {imageChoice === 'sample' && photos.length > 0 && (
              <p className="form-error" role="alert">You have {photos.length} own photograph{photos.length === 1 ? '' : 's'} queued. Remove them below or choose “My own card photograph” before saving.</p>
            )}
        </section>
        {showOwnPhotoUpload && (
          <div className="quick-add-photo-section">
            <div className="admin-view-heading">
              <div>
                <p className="eyebrow">CARD PHOTOGRAPHS</p>
                <h3>Add photos to this stock item</h3>
                <p className="admin-muted">Upload or take the card photo here. Set the front image as the main catalogue picture; add a back or detail photo if needed.</p>
              </div>
            </div>
            <PhotoStudio photos={photos} onPhotosChange={onPhotosChange} />
          </div>
        )}
        <div className="quick-add-form__footer">
          <ArchivePublicationControl
            checked={postToArchive}
            onChange={(checked) => {
              setPostToArchive(checked)
              if (checked) {
                setPostToBulkArchive(false)
                setForm((current) => ({ ...current, is_bulk: false }))
              }
            }}
            disabled={busy || Boolean(partialProductId)}
            label="Post this card straight to the public Archive"
            description="When confirmed and saved, customers will see this card in the regular Archive and can buy it while stock is available."
            confirmTitle="Post this new card to the public Archive?"
            confirmDescription="This new product will be created as active regular inventory and will appear in the customer-facing Archive after it saves successfully."
            confirmLabel="Yes, post this card"
          />
          <ArchivePublicationControl
            checked={postToBulkArchive}
            onChange={(checked) => {
              setPostToBulkArchive(checked)
              if (checked) {
                setPostToArchive(false)
                setForm((current) => ({ ...current, is_bulk: true }))
              } else {
                setForm((current) => ({ ...current, is_bulk: false }))
              }
            }}
            disabled={busy || !bulkCategoryReady || Boolean(partialProductId)}
            label="Post this card straight to the public Bulk Archive"
            description="When confirmed and saved, customers will see this card in the public Archive, and it will be stored under Bulk only in your Inventory Book."
            confirmTitle="Post this new card to the public Bulk Archive?"
            confirmDescription="This product will be created as active and marked as Bulk inventory, so it appears in the public Archive and under Bulk only in your Inventory Book."
            confirmLabel="Yes, post to Bulk Archive"
          />
          <p>{imageChoice === 'sample' && hasCatalogueReferenceImage
            ? 'The catalogue SAMPLE image will be used as the reference image. No stock photograph will be uploaded.'
            : imageChoice === 'library'
              ? 'The selected saved library photograph will be copied and linked to this product.'
              : photos.length + ' photograph' + (photos.length === 1 ? '' : 's') + ' will be linked to this product. Keep a Card front photograph in the review to show it in the public catalogue.'}</p>
          <button className="button button--gold" type="submit" disabled={busy}>
            <Save size={15} /> {busy ? 'Saving…' : partialProductId ? 'Retry photo linking' : 'Save product'}
          </button>
        </div>
      </form>

      {products.length > 0 && <p className="quick-add-note">{products.length} existing products available for duplicate checks.</p>}
    </section>
  )
}
