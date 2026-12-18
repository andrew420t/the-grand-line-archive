import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Box,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  FileSpreadsheet,
  Image,
  ImagePlus,
  Inbox,
  Layers,
  LayoutDashboard,
  Mail,
  MessageCircle,
  MapPin,
  Package,
  PackagePlus,
  Palette,
  Pencil,
  Search,
  ScanLine,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { CHARACTER_COLLECTIONS } from '../characterCollectionData'
import { supabase } from '../lib/supabase'
import { findPrimaryCatalogueMatch } from './cardCatalogue'
import { getCatalogueImageCandidates } from './catalogueImageCandidates.js'
import { CARD_FIELDS } from './cardParser'
import { attachLibraryPhotoToProduct, ensurePhotoStorageReady, getProductImagePaths, listLibraryPhotos, removeLocalPhotos, removeStoredPhotos, uploadProductPhotos } from './productStorage'
import CardScanner from './CardScanner'
import LiveCardCamera from './LiveCardCamera'
import PhotoStudio from './PhotoStudio'
import QuickAddPanel from './QuickAddPanel'
import ArchivePublicationControl from './ArchivePublicationControl'
import StockPhotographyPanel from './StockPhotographyPanel'
import ImageLibraryPanel from './ImageLibraryPanel'
import BulkImportPanel from './BulkImportPanel'
import BulkCardLookupPanel from './BulkCardLookupPanel'
import SampleLibraryPanel from './SampleLibraryPanel'
import OrderConversation from '../OrderConversation'
import SupportMessages from '../SupportMessages'
import { findCatalogueMatches, catalogueMatchToForm } from './cardCatalogue'
import CatalogueMatchCard from './CatalogueMatchCard'
import CatalogueLanguageButtons from './CatalogueLanguageButtons'
import { buildCatalogueReviewDraft, buildProductEditPayload, filterInventoryProducts, parseInventoryStockUpdate, productDeleteFailure, productUpdateFailure, saveProductBulkCategory } from './productEditPayload'
import { buildReferenceLibraryScanFields, findSetCodeMatches, PRODUCT_STATUS, PRODUCT_STATUS_OPTIONS } from './productSchema'

const blankScanFields = () =>
  Object.fromEntries(
    CARD_FIELDS.map(([key]) => [
      key,
      { value: '', confidence: 0, needsReview: true },
    ]),
  )

const adminSections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'add-stock', label: 'Add New Stock', icon: PackagePlus },
  { id: 'sample-library', label: 'Sample Library', icon: BookOpen },
  { id: 'bulk-import', label: 'Bulk Import', icon: FileSpreadsheet },
  { id: 'bulk-lookup', label: 'Bulk Card Lookup', icon: Search },
  { id: 'scan-card', label: 'Scan Card', icon: ScanLine },
  { id: 'smart-scanner', label: 'Smart Scanner', icon: Camera },
  { id: 'photography', label: 'Stock Photography', icon: Camera },
  { id: 'image-library', label: 'Image Library', icon: ImagePlus },
  { id: 'collections', label: 'Collections and Sets', icon: Layers },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'messages', label: 'Messages', icon: MessageCircle },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'account-recovery', label: 'Account Recovery', icon: Inbox },
  { id: 'customisation', label: 'Website Customisation', icon: Palette },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export default function AdminDashboard({
  user,
  isAdmin,
  profileError,
  products,
  categories,
  sets,
  siteSettings,
  siteSettingsError,
  orders,
  orderItems,
  loading,
  error,
  action,
  onSignIn,
  onReload,
  onUpdateStatus,
  onArchiveOrder,
  onRefreshProducts,
  onSaveSiteSettings,
}) {
  const [activeSection, setActiveSection] = useState('overview')
  const [messageTarget, setMessageTarget] = useState({ customerId: null, orderId: null })
  const [unreadSupportCount, setUnreadSupportCount] = useState(0)
  const [photos, setPhotos] = useState([])
  const photosRef = useRef(photos)
  photosRef.current = photos

  useEffect(() => () => {
    photosRef.current.forEach((photo) => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    })
  }, [])
  const [scanFields, setScanFields] = useState(blankScanFields)
  const [scanVersion, setScanVersion] = useState(0)
  const [scanMode, setScanMode] = useState('full-card')
  const [rawText, setRawText] = useState('')
  const [autoScanToken, setAutoScanToken] = useState(0)
  const [scannerBusy, setScannerBusy] = useState(false)
  const [smartPhotos, setSmartPhotos] = useState([])
  const smartPhotosRef = useRef(smartPhotos)
  smartPhotosRef.current = smartPhotos
  const [smartScanFields, setSmartScanFields] = useState(blankScanFields)
  const [smartScanMode, setSmartScanMode] = useState('full-card')
  const [smartRawText, setSmartRawText] = useState('')
  const [smartAutoScanToken, setSmartAutoScanToken] = useState(0)
  const [smartScannerBusy, setSmartScannerBusy] = useState(false)
  const [returnToSampleLibrary, setReturnToSampleLibrary] = useState(false)

  const addLiveScanPhoto = (file) => {
    if (!file || !String(file.type || '').startsWith('image/')) return
    const previousPhotos = photosRef.current
    // A live capture starts a new single-card scan. Remove the previous
    // front and back photos together so an old card back cannot leak into
    // the next card's OCR/catalogue result.
    previousPhotos.forEach((photo) => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    })
    const photo = {
      id: globalThis.crypto?.randomUUID?.() || `live-${Date.now()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      name: file.name || 'Live card scan',
      role: 'front',
      rotation: 0,
      cropToCard: false,
      numberCrop: false,
      numberCropAspectRatio: null,
    }
    const nextPhotos = [photo]
    photosRef.current = nextPhotos
    setPhotos(nextPhotos)
    setScanFields(blankScanFields())
    setRawText('')
    setScanMode('full-card')
    setAutoScanToken((current) => current + 1)
  }

  const addSmartScanPhoto = (file) => {
    if (!file || !String(file.type || '').startsWith('image/')) return
    smartPhotosRef.current.forEach((photo) => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    })
    const photo = {
      id: globalThis.crypto?.randomUUID?.() || `smart-live-${Date.now()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      name: file.name || 'Smart live card scan',
      role: 'front',
      rotation: 0,
      cropToCard: false,
      numberCrop: false,
      numberCropAspectRatio: null,
    }
    smartPhotosRef.current = [photo]
    setSmartPhotos([photo])
    setSmartScanFields(blankScanFields())
    setSmartRawText('')
    setSmartScanMode('full-card')
    setSmartAutoScanToken((current) => current + 1)
  }

  const addReferenceCardToStock = (referenceCard, { returnToLibrary = false } = {}) => {
    setReturnToSampleLibrary(returnToLibrary)
    const preparedFields = buildReferenceLibraryScanFields(referenceCard)
    setScanFields({
      ...blankScanFields(),
      ...preparedFields,
    })
    setRawText('')
    setScanVersion((current) => current + 1)
    setActiveSection('add-stock')
  }

  const openCustomerMessages = (customerId, orderId = null) => {
    if (!customerId) return
    setMessageTarget({ customerId: String(customerId), orderId: orderId ? String(orderId) : null })
    setActiveSection('messages')
  }

  const retryOrderEmail = async (orderId) => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const result = await supabase.functions.invoke('notify-new-order', {
      body: { orderId: String(orderId), retry: true },
    })
    if (result.error) throw new Error(result.error.message || 'The order email could not be sent.')
    await onReload()
    return result.data
  }

  const customerSummary = useMemo(() => {
    const customers = new Map()
    orders.forEach((order) => {
      const customerId = order.user_id || order.customer_id || order.profile_id
      if (!customerId) return
      const current = customers.get(String(customerId)) || { id: customerId, orders: 0 }
      current.orders += 1
      customers.set(String(customerId), current)
    })
    return [...customers.values()]
  }, [orders])

  if (!user) {
    return (
      <main className="page-width protected-page">
        <p className="eyebrow">ARCHIVE STAFF</p>
        <h1>Administrator<br /><em>sign in required.</em></h1>
        <button className="button button--gold" type="button" onClick={onSignIn}>Sign in <ArrowRight size={16} /></button>
      </main>
    )
  }
  if (!isAdmin) {
    return (
      <main className="page-width protected-page">
        <p className="eyebrow">RESTRICTED AREA</p>
        <h1>Admin access<br /><em>not permitted.</em></h1>
        <p>{profileError ? `The profile role could not be verified: ${profileError}` : 'This account does not have an administrator role.'}</p>
        <Link className="button button--outline" to="/account/orders">View your orders</Link>
      </main>
    )
  }

  const activeTab = adminSections.find((section) => section.id === activeSection) || adminSections[0]
  const pendingCount = orders.filter((order) =>
    ['pending', 'processing'].includes(String(order.status).toLowerCase()),
  ).length
  return (
    <main className="page-width admin-dashboard">
      <div className="admin-dashboard__heading">
        <div>
          <p className="eyebrow"><BadgeCheck size={14} /> GRAND LINE ARCHIVE · ADMIN</p>
          <h1>Archive <em>control.</em></h1>
          <p>Signed in as {user.email || user.id}</p>
        </div>
        <span className="admin-role"><Check size={14} /> Admin profile verified</span>
      </div>

      <div className="admin-dashboard__workspace">
        <nav className="admin-navigation" aria-label="Administrator sections">
          {adminSections.map(({ id, label, icon: Icon }) => (
            <button
              className={activeSection === id ? 'admin-navigation__item is-active' : 'admin-navigation__item'}
              type="button"
              key={id}
              aria-current={activeSection === id ? 'page' : undefined}
              onClick={() => setActiveSection(id)}
            >
              <Icon size={15} strokeWidth={1.7} />
              <span>{label}</span>{id === 'messages' && unreadSupportCount > 0 && <span className="admin-navigation__count">{unreadSupportCount}</span>}
            </button>
          ))}
        </nav>

        <div className="admin-dashboard__main">
      {activeSection === 'overview' && (
        <section className="admin-view overview-view">
          <div className="admin-view-heading">
            <div><p className="eyebrow">OVERVIEW</p><h2>The vault, at a glance.</h2></div>
            <button className="button button--outline" type="button" onClick={() => { onReload(); onRefreshProducts() }}>Refresh dashboard</button>
          </div>
          <div className="overview-metrics">
            <Metric icon={Package} label="Products in the archive" value={products.length} />
            <Metric icon={ClipboardList} label="Orders" value={orders.length} />
            <Metric icon={AlertCircle} label="Orders needing attention" value={pendingCount} />
            <Metric icon={Users} label="Customers with orders" value={customerSummary.length} />
          </div>
          <div className="overview-actions">
            <button type="button" onClick={() => setActiveSection('add-stock')}><PackagePlus size={19} /><strong>Add stock</strong><span>Enter a card manually or use scan results.</span><ArrowRight size={15} /></button>
            <button type="button" onClick={() => setActiveSection('scan-card')}><ScanLine size={19} /><strong>Scan a card</strong><span>Photograph and review OCR before saving.</span><ArrowRight size={15} /></button>
            <button type="button" onClick={() => setActiveSection('photography')}><Camera size={19} /><strong>Stock photography</strong><span>Capture card fronts, backs, and details.</span><ArrowRight size={15} /></button>
          </div>
          <div className="admin-security-note"><ShieldAlert size={16} /><span>Admin screens are role-gated in the UI. Supabase Row Level Security must also protect every product write and Storage upload.</span></div>
        </section>
      )}

      {activeSection === 'products' && (
        <ProductsSection
          products={products}
          categories={categories}
          sets={sets}
          user={user}
          onRefresh={onRefreshProducts}
        />
      )}

      <div className="admin-hidden-panel" hidden={activeSection !== 'sample-library'}>
        <SampleLibraryPanel onUsePrinting={(referenceCard) => addReferenceCardToStock(referenceCard, { returnToLibrary: true })} />
      </div>

      <div className="admin-hidden-panel" hidden={activeSection !== 'add-stock'}>
        <QuickAddPanel
          key={scanVersion}
          products={products}
          categories={categories}
          sets={sets}
          photos={photos}
          onPhotosChange={setPhotos}
          scanFields={scanFields}
          user={user}
          onSaved={({ uploadedPhotoIds = [] } = {}) => {
            const uploadedIds = new Set(uploadedPhotoIds)
            photos.filter((photo) => uploadedIds.has(photo.id)).forEach((photo) => {
              if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
            })
            setPhotos((current) => current.filter((photo) => !uploadedIds.has(photo.id)))
            setScanFields(blankScanFields())
            setScanVersion((current) => current + 1)
            setScanMode('full-card')
            setRawText('')
            onRefreshProducts()
            if (returnToSampleLibrary) {
              setReturnToSampleLibrary(false)
              setActiveSection('sample-library')
            }
          }}
          onResetScan={() => {
            setScanFields(blankScanFields())
            setScanVersion((current) => current + 1)
            setScanMode('full-card')
            setRawText('')
          }}
        />
      </div>

      <div className="admin-hidden-panel" hidden={activeSection !== 'bulk-import'}>
        <BulkImportPanel products={products} categories={categories} sets={sets} user={user} onSaved={onRefreshProducts} />
      </div>

      <div className="admin-hidden-panel" hidden={activeSection !== 'bulk-lookup'}>
        <BulkCardLookupPanel products={products} categories={categories} sets={sets} user={user} onSaved={onRefreshProducts} />
      </div>

      <div className="admin-hidden-panel" hidden={activeSection !== 'scan-card'}>
        <CardScanner
          photos={photos}
          fields={scanFields}
          setFields={setScanFields}
          rawText={rawText}
          setRawText={setRawText}
          scanMode={scanMode}
          onScanModeChange={setScanMode}
          autoScanToken={autoScanToken}
          onBusyChange={setScannerBusy}
          onContinue={() => {
            setScanVersion((current) => current + 1)
            setActiveSection('add-stock')
          }}
        />
        <div className="admin-photo-workspace">
          <div className="admin-photo-workspace__heading"><p className="eyebrow">01 · CARD PHOTOGRAPH</p><h3>Scan live, take a photo, or upload.</h3></div>
          <PhotoStudio photos={photos} onPhotosChange={setPhotos} onNumberScannerRequested={() => setScanMode('number-only')} />
        </div>
      </div>

      <div className="admin-hidden-panel" hidden={activeSection !== 'smart-scanner'}>
        <section className="admin-view">
          <div className="admin-view-heading">
            <div><p className="eyebrow">LIVE CAMERA · CATALOGUE MATCHING</p><h2>Smart card scanner.</h2><p>Point your camera at a card. The live guide helps frame it; capture a still to run the catalogue recognition workflow. Your original photo scanner remains separate.</p></div>
          </div>
          <LiveCardCamera onCapture={addSmartScanPhoto} disabled={smartScannerBusy} />
          <CardScanner
            photos={smartPhotos}
            fields={smartScanFields}
            setFields={setSmartScanFields}
            rawText={smartRawText}
            setRawText={setSmartRawText}
            scanMode={smartScanMode}
            onScanModeChange={setSmartScanMode}
            autoScanToken={smartAutoScanToken}
            onBusyChange={setSmartScannerBusy}
            onContinue={() => {
              setPhotos((current) => {
                current.forEach((photo) => { if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl) })
                return smartPhotos
              })
              photosRef.current = smartPhotos
              setScanFields(smartScanFields)
              setRawText(smartRawText)
              setScanMode(smartScanMode)
              setScanVersion((current) => current + 1)
              setActiveSection('add-stock')
            }}
          />
          <div className="admin-photo-workspace">
            <div className="admin-photo-workspace__heading"><p className="eyebrow">SMART SCANNER · PHOTO REVIEW</p><h3>Captured card.</h3></div>
            <PhotoStudio photos={smartPhotos} onPhotosChange={(next) => { smartPhotosRef.current = next; setSmartPhotos(next) }} onNumberScannerRequested={() => setSmartScanMode('number-only')} />
          </div>
        </section>
      </div>

      <div className="admin-hidden-panel" hidden={activeSection !== 'photography'}>
        <StockPhotographyPanel
          products={products}
          photos={photos}
          onPhotosChange={setPhotos}
          user={user}
          onSaved={onRefreshProducts}
        />
      </div>

      <div className="admin-hidden-panel" hidden={activeSection !== 'image-library'}>
        <ImageLibraryPanel user={user} onAddCard={addReferenceCardToStock} />
      </div>

      {activeSection === 'collections' && (
        <CollectionsSection categories={categories} sets={sets} onRefresh={onRefreshProducts} />
      )}

      {activeSection === 'orders' && (
        <OrdersSection
          orders={orders}
          orderItems={orderItems}
          products={products}
          user={user}
          loading={loading}
          error={error}
          action={action}
          onReload={onReload}
          onUpdateStatus={onUpdateStatus}
          onRetryEmail={retryOrderEmail}
          onStartConversation={openCustomerMessages}
          onArchiveOrder={onArchiveOrder}
        />
      )}

      {activeSection === 'messages' && (
        <SupportMessages
          key={messageTarget.orderId || messageTarget.customerId || 'admin-inbox'}
          user={user}
          isAdmin
          initialCustomerId={messageTarget.customerId}
          initialOrderId={messageTarget.orderId}
          onUnreadCountChange={setUnreadSupportCount}
        />
      )}

      {activeSection === 'customers' && (
        <CustomersSection customers={customerSummary} orders={orders} />
      )}

      {activeSection === 'account-recovery' && <AccountRecoveryInbox />}

      {activeSection === 'customisation' && (
        <CustomisationSection
          key={JSON.stringify(siteSettings)}
          products={products}
          settings={siteSettings}
          settingsError={siteSettingsError}
          onSave={onSaveSiteSettings}
        />
      )}
      {activeSection === 'settings' && <SettingsSection user={user} />}
      <span className="sr-only" aria-live="polite">{activeTab.label} section selected</span>
        </div>
      </div>
    </main>
  )
}

function Metric({ icon: Icon, label, value }) {
  return <article className="overview-metric"><span className="overview-metric__icon"><Icon size={17} /></span><span>{label}</span><strong>{value}</strong></article>
}

function InventoryProductImage({ product }) {
  const raw = product.raw || {}
  const storedReferenceImage = raw.catalogue_reference_image_url || raw.reference_image_url || ''
  const [referenceImages, setReferenceImages] = useState(() => getCatalogueImageCandidates(null, storedReferenceImage))
  const [referenceIndex, setReferenceIndex] = useState(0)
  const [stockImageFailed, setStockImageFailed] = useState(false)

  useEffect(() => {
    let active = true
    setStockImageFailed(false)
    setReferenceImages(getCatalogueImageCandidates(null, storedReferenceImage))
    setReferenceIndex(0)

    if (!raw.card_number) return () => { active = false }

    findPrimaryCatalogueMatch(raw.card_number, raw.language, {
      printingKey: raw.catalogue_printing_key || raw.reference_printing_key || '',
      matchId: raw.catalogue_match_id || raw.reference_match_id || '',
      setCode: raw.set_code || product.setCode || '',
      variantLabel: raw.variant_label || '',
    })
      .then((match) => {
        if (active) {
          setReferenceImages(getCatalogueImageCandidates(match, storedReferenceImage))
          setReferenceIndex(0)
        }
      })
      .catch(() => {
        if (active) {
          setReferenceImages(getCatalogueImageCandidates(null, storedReferenceImage))
          setReferenceIndex(0)
        }
      })

    return () => { active = false }
  }, [
    product.id,
    product.image,
    product.setCode,
    raw.card_number,
    raw.language,
    raw.catalogue_printing_key,
    raw.reference_printing_key,
    raw.catalogue_match_id,
    raw.reference_match_id,
    raw.set_code,
    raw.variant_label,
    raw.catalogue_reference_image_url,
    raw.reference_image_url,
  ])

  const displayStockImage = product.image && !stockImageFailed
  const displayReferenceImage = !displayStockImage ? referenceImages[referenceIndex] || '' : ''

  return (
    <div className="inventory-item__photo">
      {displayStockImage ? (
        <img src={product.image} alt={product.name + ' stock photograph'} loading="lazy" onError={() => setStockImageFailed(true)} />
      ) : displayReferenceImage ? (
        <img
          src={displayReferenceImage}
          alt={product.name + ' catalogue sample reference'}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setReferenceIndex((current) => current + 1)}
        />
      ) : (
        <Image size={22} />
      )}
    </div>
  )
}

function ProductsSection({ products, categories, sets, user, onRefresh }) {
  const [query, setQuery] = useState('')
  const [bulkFilter, setBulkFilter] = useState('regular')
  const [publicationFilter, setPublicationFilter] = useState('all')
  const [changes, setChanges] = useState({})
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editingProduct, setEditingProduct] = useState(null)
  const [lookupProduct, setLookupProduct] = useState(null)
  const [lookupMatches, setLookupMatches] = useState([])
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const visibleProducts = filterInventoryProducts(products, query, bulkFilter, publicationFilter)

  const valueFor = (product, field) =>
    changes[product.id]?.[field] ?? String(product.raw?.[field] ?? '')

  const lookupProductCard = async (product) => {
    const cardNumber = product.raw?.card_number
    if (!cardNumber) {
      setError('This product has no card number. Edit the card and add its card number first.')
      return
    }
    setLookupProduct(product)
    setLookupMatches([])
    setLookupError('')
    setLookupBusy(true)
    try {
      const matches = await findCatalogueMatches(cardNumber)
      setLookupMatches(matches)
      if (!matches.length) setLookupError('No matching catalogue records were found for this card number.')
    } catch (lookupFailure) {
      setLookupError(lookupFailure.message || 'Card lookup failed.')
    } finally {
      setLookupBusy(false)
    }
  }

  const applyProductCatalogueMatch = (match) => {
    if (!lookupProduct) return
    const raw = lookupProduct.raw || {}
    const details = catalogueMatchToForm(match)
    const matchingSet = sets.find((set) =>
      String(set.code || '').replace(/-/g, '').toUpperCase() === String(match.setCode || '').replace(/-/g, '').toUpperCase()
    )
    const matchingCategory = categories.find((category) =>
      String(category.name || '').toLowerCase() === String(match.category || '').toLowerCase()
    )
    const draft = buildCatalogueReviewDraft(raw, details, matchingSet?.id || '', matchingCategory?.id || '')

    // This selection only prepares an editor draft. No product row is changed
    // until the administrator reviews the details and explicitly saves.
    setEditingProduct({
      ...lookupProduct,
      catalogueDraftValues: draft.values,
      catalogueDraftPayload: draft.payload,
      catalogueDraftImageUrl: details.catalogue_reference_image_url || details.reference_image_url || '',
      catalogueDraftImageName: details.name || lookupProduct.name,
    })
    setLookupProduct(null)
    setLookupMatches([])
    setLookupError('')
  }

  const saveInventory = async (product) => {
    if (!supabase) {
      setError('Supabase is not configured.')
      return
    }
    const raw = product.raw || {}
    const values = changes[product.id] || {}
    const stockUpdate = parseInventoryStockUpdate(values, raw)
    if (!stockUpdate) {
      setError('Enter a non-negative whole-number quantity and a valid price. Neither field can be blank.')
      return
    }

    setBusyId(String(product.id))
    setError('')
    setNotice('')
    try {
      const result = await supabase
        .from('products')
        .update({ ...stockUpdate, updated_at: new Date().toISOString() })
        .eq('id', product.id)
        .select('id')
        .maybeSingle()
      const updateFailure = productUpdateFailure(result)
      if (updateFailure) {
        setError(`Stock was not updated: ${updateFailure}`)
      } else {
        setNotice(`${product.name} inventory updated.`)
        onRefresh()
      }
    } catch (stockError) {
      setError(`Stock was not updated: ${stockError.message || 'Unexpected error.'}`)
    } finally {
      setBusyId('')
    }
  }

  const toggleBulkCategory = async (product) => {
    if (!('is_bulk' in (product.raw || {}))) {
      setError('The live products table is missing the is_bulk field. Refresh the page; if this message remains, apply the product-bulk-category migration.')
      return
    }
    const nextValue = product.raw.is_bulk !== true
    setBusyId(String(product.id))
    setError('')
    setNotice('')
    try {
      await saveProductBulkCategory(supabase, product.id, nextValue)
      setNotice(nextValue
        ? `✓ ${product.name} has been added to Bulk inventory. Select “Bulk only” to see it.`
        : `✓ ${product.name} has been removed from Bulk and returned to regular inventory.`)
      onRefresh()
    } catch (bulkError) {
      setError(`Bulk category was not updated: ${bulkError.message || 'Unexpected error.'}`)
    } finally {
      setBusyId('')
    }
  }

  const toggleArchivePublication = async (product, willPublish) => {
    if (!supabase) {
      setError('Supabase is not configured.')
      return
    }
    const nextStatus = willPublish ? PRODUCT_STATUS.PUBLIC : PRODUCT_STATUS.PRIVATE

    setBusyId(String(product.id))
    setError('')
    setNotice('')
    try {
      const result = await supabase
        .from('products')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', product.id)
        .select('id')
        .maybeSingle()
      const updateFailure = productUpdateFailure(result)
      if (updateFailure) {
        setError(`Product publication was not updated: ${updateFailure}`)
      } else {
        setNotice(willPublish ? `${product.name} is now posted to the public Archive.` : `${product.name} is now private in the Inventory Book.`)
        onRefresh()
      }
    } catch (publicationError) {
      setError(`Product publication was not updated: ${publicationError.message || 'Unexpected error.'}`)
    } finally {
      setBusyId('')
    }
  }

  const deleteProduct = async (product) => {
    if (!window.confirm(`Permanently delete "${product.name}" from the archive?`)) return
    setBusyId(String(product.id))
    setError('')
    setNotice('')
    try {
      const imagePaths = await getProductImagePaths(product.id)
      const result = await supabase.from('products').delete().eq('id', product.id).select('id').maybeSingle()
      const deleteFailure = productDeleteFailure(result)
      if (deleteFailure) {
        setError(`Product was not deleted: ${deleteFailure}`)
        return
      }
      onRefresh()
      try {
        await removeStoredPhotos(imagePaths)
        setNotice(`${product.name} was deleted.`)
      } catch (cleanupError) {
        setError(`${product.name} was deleted, but its Storage images could not be removed: ${cleanupError.message}`)
      }
    } catch (deleteError) {
      setError(`Product was not deleted: ${deleteError.message}`)
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="admin-view">
      <div className="admin-view-heading"><div><p className="eyebrow">PRODUCTS</p><h2>Inventory book</h2></div><button className="button button--outline" type="button" onClick={onRefresh}>Refresh products</button></div>
      <div className="admin-product-toolbar">
        <label className="search-field admin-product-search"><Search size={16} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, card number, rarity, set…" /></label>
        <label className="form-field admin-product-filter">
          <span>Inventory view</span>
          <select value={bulkFilter} onChange={(event) => setBulkFilter(event.target.value)}>
            <option value="regular">Regular inventory ({products.filter((product) => product.raw?.is_bulk !== true).length})</option>
            <option value="bulk">Bulk only ({products.filter((product) => product.raw?.is_bulk === true).length})</option>
            <option value="all">All inventory ({products.length})</option>
          </select>
        </label>
        <label className="form-field admin-product-filter">
          <span>Archive publication</span>
          <select value={publicationFilter} onChange={(event) => setPublicationFilter(event.target.value)}>
            <option value="all">All cards ({products.length})</option>
            <option value="published">Posted to Archive ({products.filter((product) => String(product.raw?.status || '').trim().toLowerCase() === 'active').length})</option>
            <option value="private">Not posted ({products.filter((product) => String(product.raw?.status || '').trim().toLowerCase() !== 'active').length})</option>
          </select>
        </label>
      </div>
      {error && <div className="error-notice"><ShieldAlert size={15} /><span>{error}</span></div>}
      {notice && <div className="success-notice"><Check size={15} /><span>{notice}</span></div>}
      {visibleProducts.length ? (
        <div className="inventory-list">
          {visibleProducts.map((product) => {
            const raw = product.raw || {}
            return (
              <article className="inventory-item" key={product.id}>
                <InventoryProductImage product={product} />
                <div className="inventory-item__details"><p className="eyebrow">{product.setCode ? `${product.setCode} · ` : ''}{product.setName || product.category || 'CARD'}</p><h3>{product.name}</h3><span>{raw.card_number || 'Card number not recorded'} · {product.rarity || 'Rarity not recorded'}</span><span>{[raw.language, raw.variant_label].filter(Boolean).join(' · ') || 'Language / printing not recorded'}</span>{raw.catalogue_printing_key && <span className="admin-muted">Printing: {raw.catalogue_printing_key}</span>}<span className={String(raw.status || '').toLowerCase() === 'active' ? 'inventory-publication-status is-published' : 'inventory-publication-status'}>{String(raw.status || '').toLowerCase() === 'active' ? 'Published in Archive' : 'Private · Inventory only'}</span>{raw.is_bulk === true && <span className="inventory-bulk-badge">BULK INVENTORY</span>}</div>
                <label className="form-field inventory-input"><span>GBP price</span><input type="number" min="0" step="0.01" value={valueFor(product, 'price') ?? raw.price ?? ''} onChange={(event) => setChanges((current) => ({ ...current, [product.id]: { ...current[product.id], price: event.target.value } }))} /></label>
                <label className="form-field inventory-input"><span>Quantity</span><input type="number" min="0" step="1" value={valueFor(product, 'stock') ?? raw.stock_quantity ?? 0} onChange={(event) => setChanges((current) => ({ ...current, [product.id]: { ...current[product.id], stock: event.target.value } }))} /></label>
                <button className="button button--outline inventory-save" type="button" disabled={busyId === String(product.id)} onClick={() => saveInventory(product)}>{busyId === String(product.id) ? 'Saving…' : 'Update stock'}</button>
                <div className="inventory-item__actions">
                  <ArchivePublicationControl
                    checked={String(raw.status || '').toLowerCase() === PRODUCT_STATUS.PUBLIC}
                    onChange={(nextValue) => toggleArchivePublication(product, nextValue)}
                    disabled={busyId === String(product.id)}
                    label={String(raw.status || '').toLowerCase() === PRODUCT_STATUS.PUBLIC ? 'Posted to Archive' : 'Post to Archive'}
                    description="Customers can see and buy this card while stock is available."
                    confirmTitle={String(raw.status || '').toLowerCase() === PRODUCT_STATUS.PUBLIC ? 'Remove this card from the public Archive?' : 'Post this card to the public Archive?'}
                    confirmDescription={String(raw.status || '').toLowerCase() === PRODUCT_STATUS.PUBLIC
                      ? 'This card will be hidden from customers and kept in your private Inventory Book.'
                      : 'This card will become visible to customers in the Archive and can be purchased while stock is available.'}
                    confirmLabel={String(raw.status || '').toLowerCase() === PRODUCT_STATUS.PUBLIC ? 'Yes, make private' : 'Yes, post to Archive'}
                  />
                  <button
                    className={raw.is_bulk === true ? 'button button--gold is-bulk-selected' : 'button button--outline'}
                    type="button"
                    title={raw.is_bulk === true ? 'This card is in Bulk. Click to return it to regular inventory.' : 'Move this card into Bulk inventory.'}
                    disabled={busyId === String(product.id)}
                    aria-pressed={raw.is_bulk === true}
                    onClick={() => toggleBulkCategory(product)}
                  >
                    <span className={raw.is_bulk === true ? 'bulk-check-block is-checked' : 'bulk-check-block'} aria-hidden="true">
                      {raw.is_bulk === true ? <Check size={12} /> : <PackagePlus size={12} />}
                    </span>
                    {busyId === String(product.id) ? 'Saving…' : raw.is_bulk === true ? 'In bulk · Remove' : 'Add to bulk'}
                  </button>
                  <button className="button button--outline" type="button" onClick={() => setEditingProduct(product)}><Pencil size={14} /> Edit card</button>
                  <button className="button button--outline" type="button" disabled={busyId === String(product.id) || !raw.card_number} onClick={() => lookupProductCard(product)}><Search size={14} /> Look up card</button>
                  <button className="button button--danger" type="button" disabled={busyId === String(product.id)} onClick={() => deleteProduct(product)}><Trash2 size={14} /> Delete</button>
                </div>
              </article>
            )
          })}
        </div>
      ) : <EmptyAdminState
        icon={Package}
        heading={publicationFilter === 'published' ? 'No cards posted to the Archive.' : publicationFilter === 'private' ? 'No unpublished cards found.' : bulkFilter === 'bulk' ? 'No bulk cards found.' : 'No products found.'}
        text={query
          ? 'Try another search or inventory view.'
          : publicationFilter === 'published'
            ? 'Cards you post to the public Archive will appear here.'
            : publicationFilter === 'private'
              ? 'Cards that have not been posted to the public Archive will appear here.'
              : bulkFilter === 'bulk'
            ? 'Use Add to bulk on an existing card, or select Add to bulk when creating new stock.'
            : bulkFilter === 'regular' && products.some((product) => product.raw?.is_bulk === true)
              ? 'There are no regular cards in this view. Switch to Bulk only or All inventory.'
              : 'The products table currently has no visible rows. Add a card to start the inventory.'}
      />}
      {lookupProduct && (
        <div className="modal-backdrop product-edit-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !lookupBusy) setLookupProduct(null) }}>
          <section className="product-edit-modal catalogue-product-lookup" role="dialog" aria-modal="true" aria-labelledby="catalogue-product-lookup-title">
            <div className="product-edit-modal__heading">
              <div><p className="eyebrow">CARD CATALOGUE</p><h2 id="catalogue-product-lookup-title">Find missing details.</h2><p className="admin-muted">{lookupProduct.name} · {lookupProduct.raw?.card_number}</p></div>
              <button className="icon-button" type="button" aria-label="Close lookup" disabled={lookupBusy} onClick={() => setLookupProduct(null)}><X size={18} /></button>
            </div>
            <p className="admin-muted">Choose the correct language, set and printing. Only blank card-detail fields will be filled. Price, quantity, condition, status and your uploaded product photos will not be changed.</p>
            {lookupBusy && <p className="admin-muted">Searching English and Japanese catalogue records…</p>}
            {lookupError && <p className="form-error" role="alert">{lookupError}</p>}
            <div className="catalogue-product-lookup__matches">
              {lookupMatches.map((match) => (
                <CatalogueMatchCard key={match.id} match={match} onUseDetails={() => applyProductCatalogueMatch(match)} useLabel="Fill missing details" disabled={false} />
              ))}
            </div>
          </section>
        </div>
      )}
      {editingProduct && (
        <ProductEditModal
          product={editingProduct}
          categories={categories}
          sets={sets}
          user={user}
          initialValues={editingProduct.catalogueDraftValues}
          initialPayload={editingProduct.catalogueDraftPayload}
          catalogueImageUrl={editingProduct.catalogueDraftImageUrl}
          onClose={() => setEditingProduct(null)}
          onSaved={() => {
            setEditingProduct(null)
            onRefresh()
          }}
          onBulkUpdated={(isBulk) => {
            setNotice(isBulk
              ? `✓ ${editingProduct.name} has been added to Bulk inventory.`
              : `✓ ${editingProduct.name} has been removed from Bulk inventory.`)
            onRefresh()
          }}
        />
      )}
    </section>
  )
}

const productEditFields = [
  { key: 'name', label: 'Card name', columns: ['name'], required: true },
  { key: 'description', label: 'Product description', columns: ['description'], multiline: true },
  { key: 'card_number', label: 'Card number', columns: ['card_number'] },
  { key: 'rarity', label: 'Rarity', columns: ['rarity'], options: ['Leader', 'Common', 'Uncommon', 'Rare', 'Super Rare', 'Secret Rare', 'Special', 'Treasure Rare', 'Promo'] },
  { key: 'color', label: 'Colour', columns: ['color'] },
  { key: 'power', label: 'Power', columns: ['power'], numeric: true },
  { key: 'cost', label: 'Cost', columns: ['cost'], numeric: true },
  { key: 'card_type', label: 'Card type', columns: ['card_type'] },
  { key: 'effect_text', label: 'Card effect', columns: ['effect_text'], multiline: true },
  { key: 'counter', label: 'Counter', columns: ['counter'], numeric: true },
  { key: 'trigger_text_en', label: 'Trigger · English', columns: ['trigger_text_en'], multiline: true },
  { key: 'trigger_text_ja', label: 'Trigger · Japanese', columns: ['trigger_text_ja'], multiline: true },
  { key: 'attributes', label: 'Attributes', columns: ['attributes'] },
  { key: 'language', label: 'Language', columns: ['language'], options: ['English', 'Japanese', 'Chinese', 'Korean'] },
  { key: 'classification', label: 'Classification', columns: ['classification'] },
  { key: 'condition', label: 'Condition', columns: ['condition'] },
  { key: 'price', label: 'GBP price', columns: ['price'], numeric: true },
  { key: 'stock', label: 'Stock quantity', columns: ['stock_quantity'], numeric: true },
  { key: 'category_id', label: 'Category', columns: ['category_id'], select: 'categories' },
  { key: 'set_id', label: 'Set', columns: ['set_id'], select: 'sets' },
  { key: 'featured', label: 'Featured product', columns: ['featured'], checkbox: true },
  { key: 'is_bulk', label: 'Bulk inventory category', columns: ['is_bulk'], checkbox: true, button: true },
  { key: 'status', label: 'Status', columns: ['status'], options: PRODUCT_STATUS_OPTIONS },
  { key: 'slug', label: 'Slug', columns: ['slug'] },
  { key: 'variant_label', label: 'Variant label', columns: ['variant_label'] },
  { key: 'character_collection_key', label: 'Character collection', columns: ['character_collection_key'], select: 'characters' },
]

function ProductEditModal({
  product,
  categories,
  sets,
  user,
  initialValues = {},
  initialPayload = {},
  catalogueImageUrl = '',
  onClose,
  onSaved,
  onBulkUpdated,
}) {
  const raw = product.raw || {}
  const fields = productEditFields
    .map((field) => ({ ...field, column: field.columns.find((column) => column in raw) }))
    .filter((field) => field.column)
  const [values, setValues] = useState(() =>
    Object.fromEntries(fields.map((field) => [
      field.key,
      initialValues[field.column] ?? initialValues[field.key] ?? raw[field.column] ?? '',
    ])),
  )
  const [busy, setBusy] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkNotice, setBulkNotice] = useState('')
  const [error, setError] = useState('')
  const [photos, setPhotos] = useState([])
  const [imageChoice, setImageChoice] = useState(() => (
    raw.image_url || product.image
      ? 'keep'
      : catalogueImageUrl || raw.catalogue_reference_image_url || raw.reference_image_url
        ? 'sample'
        : 'own'
  ))
  const [libraryPhotos, setLibraryPhotos] = useState([])
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [libraryError, setLibraryError] = useState('')
  const [selectedLibraryPhoto, setSelectedLibraryPhoto] = useState(null)
  const photosRef = useRef(photos)
  photosRef.current = photos
  const sampleImage = catalogueImageUrl || raw.catalogue_reference_image_url || raw.reference_image_url || ''

  useEffect(() => () => {
    photosRef.current.forEach((photo) => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    })
  }, [])

  useEffect(() => {
    if (imageChoice !== 'library' || !user?.id) return undefined
    let active = true
    setLibraryLoading(true)
    setLibraryError('')
    listLibraryPhotos(user.id)
      .then((items) => { if (active) setLibraryPhotos(items) })
      .catch((loadError) => { if (active) setLibraryError(loadError.message || 'Could not load your uploaded image library.') })
      .finally(() => { if (active) setLibraryLoading(false) })
    return () => { active = false }
  }, [imageChoice, user?.id])

  const closeEditor = () => {
    photosRef.current.forEach((photo) => {
      if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    })
    photosRef.current = []
    onClose()
  }

  const toggleBulkImmediately = async () => {
    const columnAvailable = fields.some((field) => field.key === 'is_bulk')
    if (!columnAvailable) {
      setError('Bulk inventory is not enabled in this database. Apply the product-bulk-category migration first.')
      return
    }
    const nextValue = values.is_bulk !== true
    setBulkBusy(true)
    setError('')
    setBulkNotice('')
    try {
      await saveProductBulkCategory(supabase, product.id, nextValue)
      setValues((current) => ({ ...current, is_bulk: nextValue }))
      const message = nextValue
        ? '✓ Added to Bulk inventory. Use the Bulk only filter to find this card.'
        : '✓ Removed from Bulk inventory. This card is back in Regular inventory.'
      setBulkNotice(message)
      onBulkUpdated?.(nextValue)
    } catch (bulkError) {
      setError(`Bulk category was not updated: ${bulkError.message || 'Unexpected error.'}`)
    } finally {
      setBulkBusy(false)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (!supabase) {
      setError('Supabase is not configured.')
      return
    }
    if (imageChoice === 'own' && !photos.some((photo) => photo.role === 'front')) {
      setError('Add or capture a Card front photograph, or choose the sample image or an image from your library.')
      return
    }
    if (imageChoice === 'library' && !selectedLibraryPhoto) {
      setError('Choose one of your uploaded Image Library photos first.')
      return
    }

    const payload = {
      ...buildProductEditPayload(fields, values, raw),
      ...initialPayload,
    }
    // Keep the legacy single-language field aligned with the selected card
    // language for older catalogue consumers while retaining both translations.
    const selectedLanguage = String(values.language || raw.language || '').trim().toLowerCase()
    if (selectedLanguage === 'japanese' || selectedLanguage === 'ja' || selectedLanguage === 'jp' || selectedLanguage === 'jpn') {
      payload.trigger_text = String(values.trigger_text_ja || '').trim() || null
    } else if (selectedLanguage === 'english' || selectedLanguage === 'en' || selectedLanguage === 'eng') {
      payload.trigger_text = String(values.trigger_text_en || '').trim() || null
    }
    if (imageChoice === 'sample' && 'image_url' in raw) payload.image_url = null
    if (fields.some((field) => field.key === 'name') && !String(values.name || '').trim()) {
      setError('Card name is required.')
      return
    }
    if (fields.some((field) => field.key === 'price' || field.key === 'stock') &&
        fields.some((field) => ['price', 'stock'].includes(field.key) && values[field.key] === '')) {
      setError('Price and stock quantity are required. Optional card details can be cleared.')
      return
    }
    if (Object.values(payload).some((value) => typeof value === 'number' && !Number.isFinite(value))) {
      setError('Enter valid numbers for price, power, cost, and stock.')
      return
    }

    setBusy(true)
    setError('')
    let detailsSaved = false
    try {
      if (imageChoice === 'own' || imageChoice === 'library') await ensurePhotoStorageReady()
      const result = await supabase.from('products').update(payload).eq('id', product.id).select('id').maybeSingle()
      const updateFailure = productUpdateFailure(result)
      if (updateFailure) {
        setError(`Product was not updated: ${updateFailure}`)
        return
      }
      detailsSaved = true

      if (imageChoice === 'own') {
        await uploadProductPhotos({ productId: product.id, userId: user.id, photos })
        await removeLocalPhotos(photos)
        setPhotos([])
        photosRef.current = []
      } else if (imageChoice === 'library') {
        await attachLibraryPhotoToProduct({
          productId: product.id,
          userId: user.id,
          photo: selectedLibraryPhoto,
        })
      }
      onSaved()
    } catch (saveError) {
      setError(detailsSaved
        ? `Card details were saved, but the selected photo was not linked: ${saveError.message || 'Unexpected error.'} You can retry Save changes without losing your draft.`
        : `Product was not updated: ${saveError.message || 'Unexpected error.'}`)
    } finally {
      setBusy(false)
    }
  }

  const renderField = (field) => {
    const value = values[field.key]
    if (field.key === 'status') {
      return (
        <ArchivePublicationControl
          key={field.key}
          checked={String(value || '').toLowerCase() === PRODUCT_STATUS.PUBLIC}
          onChange={(nextValue) => setValues((current) => ({
            ...current,
            status: nextValue ? PRODUCT_STATUS.PUBLIC : PRODUCT_STATUS.PRIVATE,
          }))}
          disabled={busy}
          label="Post this card straight to the public Archive"
          description="When saved, customers can see this card and buy it while stock is available."
          confirmTitle={String(value || '').toLowerCase() === PRODUCT_STATUS.PUBLIC
            ? 'Remove this card from the public Archive?'
            : 'Post this card to the public Archive?'}
          confirmDescription={String(value || '').toLowerCase() === PRODUCT_STATUS.PUBLIC
            ? 'This card will be hidden from customers and kept in your private Inventory Book.'
            : 'This card will be visible to customers in the Archive after you save these edits.'}
          confirmLabel={String(value || '').toLowerCase() === PRODUCT_STATUS.PUBLIC ? 'Yes, make private' : 'Yes, post to Archive'}
        />
      )
    }
    if (field.button) return null
    if (field.checkbox) {
      return (
        <label className="check-field" key={field.key}>
          <input type="checkbox" checked={Boolean(value)} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.checked }))} />
          <span>{field.label}</span>
        </label>
      )
    }
    if (field.select) {
      const options = field.select === 'sets' ? sets : field.select === 'characters' ? CHARACTER_COLLECTIONS : categories
      return (
        <label className="form-field" key={field.key}>
          <span>{field.label}</span>
          <select value={value ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}>
            <option value="">{field.select === 'characters' ? 'Not assigned to a character' : `No ${field.label.toLowerCase()}`}</option>
            {options.map((option) => <option value={field.select === 'characters' ? option.key : option.id} key={field.select === 'characters' ? option.key : option.id}>{field.select === 'sets' && option.code ? `${option.name} · ${option.code}` : option.label || option.name || option.title || option.id}</option>)}
          </select>
        </label>
      )
    }
    if (field.options) {
      const options = [...new Set([value, ...field.options].filter(Boolean))]
      return (
        <label className="form-field" key={field.key}>
          <span>{field.label}</span>
          <select value={value || ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}>
            <option value="">— Clear field —</option>
            {options.map((option) => <option value={option} key={option}>{option}</option>)}
          </select>
        </label>
      )
    }
    if (field.key === 'condition') {
      return (
        <label className="form-field" key={field.key}>
          <span>{field.label}</span>
          <select value={value || ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}>
            <option value="">— Clear field —</option>
            {['Near Mint', 'Lightly Played', 'Moderately Played', 'Heavily Played', 'Damaged'].map((condition) => <option key={condition}>{condition}</option>)}
          </select>
        </label>
      )
    }
    return (
      <div className={`form-field ${field.multiline ? 'form-field--wide' : ''}`} key={field.key}>
        <span>{field.label}</span>
        {field.multiline ? (
          <textarea aria-label={field.label} rows="4" value={value ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} />
        ) : (
          <input aria-label={field.label} required={field.required} type={field.numeric ? 'number' : 'text'} min={field.numeric ? '0' : undefined} step={field.key === 'price' ? '0.01' : field.numeric ? '1' : undefined} value={value ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} />
        )}
        {['name', 'effect_text', 'classification'].includes(field.key) && (
          <CatalogueLanguageButtons cardNumber={values.card_number || raw.card_number} fieldKey={field.key} onApply={(nextValue) => setValues((current) => ({ ...current, [field.key]: nextValue }))} />
        )}
      </div>
    )
  }

  return (
    <div className="modal-backdrop product-edit-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) closeEditor() }}>
      <section className="product-edit-modal" role="dialog" aria-modal="true" aria-labelledby="product-edit-title">
        <div className="product-edit-modal__heading">
          <div><p className="eyebrow">PRODUCT MANAGEMENT</p><h2 id="product-edit-title">Edit card details.</h2></div>
          <div className="product-edit-modal__heading-actions">
            {fields.some((field) => field.key === 'is_bulk') && (
              <button
                className={values.is_bulk ? 'button button--gold is-bulk-selected' : 'button button--outline'}
                type="button"
                aria-pressed={Boolean(values.is_bulk)}
                disabled={busy || bulkBusy}
                onClick={toggleBulkImmediately}
              >
                <span className={values.is_bulk ? 'bulk-check-block is-checked' : 'bulk-check-block'} aria-hidden="true">
                  {values.is_bulk ? <Check size={12} /> : <PackagePlus size={12} />}
                </span>
                {bulkBusy ? 'Saving…' : values.is_bulk ? 'In bulk · Remove' : 'Add to bulk'}
              </button>
            )}
            <button className="icon-button" type="button" aria-label="Close editor" disabled={busy} onClick={closeEditor}><X size={18} /></button>
          </div>
        </div>
        {fields.some((field) => field.key === 'is_bulk') && (
          <p className="admin-muted product-edit-bulk-hint">Bulk classification is separate from the card category. The Bulk button saves immediately; other edits still require Save changes.</p>
        )}
        {bulkNotice && <div className="success-notice product-edit-bulk-notice" role="status"><Check size={15} /><span>{bulkNotice}</span></div>}
        <p className="admin-muted">Review the catalogue values, correct anything that does not match your physical card, then choose the photo the Archive should show.</p>
        <form className="product-edit-form" onSubmit={submit}>
          {fields.map(renderField)}
          <section className="product-edit-photo-choice form-field--wide" aria-labelledby="product-edit-photo-title">
            <div className="product-edit-photo-choice__heading">
              <p className="eyebrow">CARD PHOTOGRAPH</p>
              <h3 id="product-edit-photo-title">Choose the image for this product.</h3>
              <p className="admin-muted">The catalogue sample is a reference image. You can use it, take a fresh photograph, or reuse one of your uploaded Image Library photos.</p>
            </div>
            <div className="product-edit-photo-choice__options">
              {raw.image_url && (
                <label className={imageChoice === 'keep' ? 'quick-add-image-choice__option is-selected' : 'quick-add-image-choice__option'}>
                  <input type="radio" name="product-edit-image-choice" checked={imageChoice === 'keep'} onChange={() => setImageChoice('keep')} disabled={busy} />
                  <span><strong>Keep current product photo</strong><small>Leave the image already attached to this product unchanged.</small></span>
                </label>
              )}
              <label className={imageChoice === 'sample' ? 'quick-add-image-choice__option is-selected' : 'quick-add-image-choice__option'}>
                <input type="radio" name="product-edit-image-choice" checked={imageChoice === 'sample'} onChange={() => setImageChoice('sample')} disabled={busy || !sampleImage} />
                <span><strong>Use stock sample photo</strong><small>{sampleImage ? 'Use the catalogue reference image, including any SAMPLE watermark.' : 'This catalogue match does not include a sample image.'}</small></span>
              </label>
              {sampleImage && imageChoice === 'sample' && (
                <div className="product-edit-photo-choice__sample">
                  <img src={sampleImage} alt={(product.catalogueDraftImageName || product.name) + ' catalogue sample image'} />
                  <span>Catalogue SAMPLE image selected</span>
                </div>
              )}
              <label className={imageChoice === 'own' ? 'quick-add-image-choice__option is-selected' : 'quick-add-image-choice__option'}>
                <input type="radio" name="product-edit-image-choice" checked={imageChoice === 'own'} onChange={() => setImageChoice('own')} disabled={busy} />
                <span><strong>Take a photo or upload from camera</strong><small>Capture the physical card front, or choose an image file from this device.</small></span>
              </label>
              {imageChoice === 'own' && <div className="product-edit-photo-choice__studio"><PhotoStudio photos={photos} onPhotosChange={setPhotos} /></div>}
              <label className={imageChoice === 'library' ? 'quick-add-image-choice__option is-selected' : 'quick-add-image-choice__option'}>
                <input type="radio" name="product-edit-image-choice" checked={imageChoice === 'library'} onChange={() => setImageChoice('library')} disabled={busy} />
                <span><strong>Use an image from my Image Library</strong><small>Choose one of the photos you have already uploaded to the administrator Image Library.</small></span>
              </label>
              {imageChoice === 'library' && (
                <div className="product-edit-library-picker">
                  {libraryLoading && <p className="admin-muted">Loading your uploaded photos…</p>}
                  {libraryError && <p className="form-error" role="alert">{libraryError}</p>}
                  {!libraryLoading && !libraryError && libraryPhotos.length === 0 && <p className="admin-muted">No uploaded photos were found in your Image Library.</p>}
                  {libraryPhotos.length > 0 && (
                    <div className="product-edit-library-grid">
                      {libraryPhotos.map((photo) => (
                        <button
                          className={selectedLibraryPhoto?.path === photo.path ? 'product-edit-library-photo is-selected' : 'product-edit-library-photo'}
                          type="button"
                          key={photo.path}
                          aria-pressed={selectedLibraryPhoto?.path === photo.path}
                          disabled={busy}
                          onClick={() => setSelectedLibraryPhoto(photo)}
                        >
                          <img src={photo.url} alt={photo.name || 'Uploaded library photo'} loading="lazy" />
                          <span>{photo.name || 'Uploaded photo'}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {selectedLibraryPhoto && <p className="admin-muted">Selected: {selectedLibraryPhoto.name || selectedLibraryPhoto.path}</p>}
                </div>
              )}
            </div>
          </section>
          {error && <p className="form-error form-field--wide" role="alert">{error}</p>}
          <div className="product-edit-modal__actions">
            <button className="button button--outline" type="button" disabled={busy} onClick={closeEditor}>Cancel</button>
            <button className="button button--gold" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'} <ArrowRight size={15} /></button>
          </div>
        </form>
      </section>
    </div>
  )
}

const ONE_PIECE_OP_EB_SETS = [
  { code: 'OP-01', name: 'Romance Dawn' },
  { code: 'OP-02', name: 'Paramount War' },
  { code: 'OP-03', name: 'Pillars of Strength' },
  { code: 'OP-04', name: 'Kingdoms of Intrigue' },
  { code: 'OP-05', name: 'Awakening of the New Era' },
  { code: 'OP-06', name: 'Wings of the Captain' },
  { code: 'OP-07', name: '500 Years in the Future' },
  { code: 'OP-08', name: 'Two Legends' },
  { code: 'OP-09', name: 'Emperors in the New World' },
  { code: 'OP-10', name: 'Royal Blood' },
  { code: 'OP-11', name: 'A Fist of Divine Speed' },
  { code: 'OP-12', name: 'Legacy of the Master' },
  { code: 'OP-13', name: 'Carrying On His Will' },
  { code: 'OP14-EB04', name: "The Azure Sea's Seven" },
  { code: 'OP15-EB04', name: "Adventure on Kami's Island" },
  { code: 'OP-16', name: 'The Time of Battle' },
  { code: 'OP-17', name: "The World's Strongest Warriors" },
  { code: 'OP-18', name: 'The Dominance of God' },
  { code: 'EB-01', name: 'Memorial Collection' },
  { code: 'EB-02', name: 'Anime 25th Collection' },
  { code: 'EB-03', name: 'One Piece Heroines Edition' },
  { code: 'EB-04', name: 'Egghead Crisis' },
  { code: 'EB-05', name: 'One Piece Heroines Edition vol.2' },
  { code: 'PRB-01', name: 'Premium Booster -The Best-' },
  { code: 'PRB-02', name: 'Premium Booster -The Best- Vol. 2' },
]
function CollectionsSection({ categories, sets, onRefresh }) {
  const [categoryName, setCategoryName] = useState('')
  const [setName, setSetName] = useState('')
  const [setCode, setSetCode] = useState('')
  const [setDescription, setSetDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [importingSets, setImportingSets] = useState(false)

  const importOfficialSets = async () => {
    if (!supabase) {
      setError('Supabase is not configured.')
      return
    }
    setImportingSets(true)
    setError('')
    setNotice('')
    try {
      const existing = await supabase.from('sets').select('id,name,code')
      if (existing.error) throw new Error('Could not read existing card sets: ' + existing.error.message)
      const knownCodes = new Set((existing.data || []).map((item) => String(item.code || '').replace(/-/g, '').toUpperCase()).filter(Boolean))
      const knownNames = new Set((existing.data || []).map((item) => String(item.name || '').trim().toLowerCase()).filter(Boolean))
      const missing = ONE_PIECE_OP_EB_SETS.filter((item) =>
        !knownCodes.has(item.code.replace(/-/g, '').toUpperCase()) && !knownNames.has(item.name.toLowerCase())
      )
      if (!missing.length) {
        setNotice('All 25 OP, EB and PRB sets are already in Card Sets. Nothing needed adding.')
        return
      }
      const result = await supabase.from('sets').insert(missing.map((item) => ({
        id: globalThis.crypto.randomUUID(),
        name: item.name,
        code: item.code,
        description: 'One Piece Card Game ' + item.code + ' set',
        created_at: new Date().toISOString(),
      })))
      if (result.error) throw new Error('Could not add the card sets: ' + result.error.message)
      setNotice('Added ' + missing.length + ' missing OP, EB and PRB sets. ' + (ONE_PIECE_OP_EB_SETS.length - missing.length) + ' were already present.')
      onRefresh()
    } catch (importError) {
      setError(importError.message || 'Could not import the official OP, EB and PRB sets.')
    } finally {
      setImportingSets(false)
    }
  }

  const addCategory = async (event) => {
    event.preventDefault()
    if (!supabase) {
      setError('Supabase is not configured.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const duplicate = await supabase.from('categories').select('id').eq('name', categoryName.trim()).limit(1)
      if (duplicate.error) throw new Error(`Could not check the category name: ${duplicate.error.message}`)
      if (duplicate.data?.length) throw new Error('A category with that name already exists.')
      const result = await supabase.from('categories').insert({
        id: globalThis.crypto.randomUUID(),
        name: categoryName.trim(),
        created_at: new Date().toISOString(),
      })
      if (result.error) throw new Error(`Category was not saved: ${result.error.message}`)
      setCategoryName('')
      setNotice('Category added.')
      onRefresh()
    } catch (categoryError) {
      setError(categoryError.message || 'Category was not saved. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const addSet = async (event) => {
    event.preventDefault()
    if (!supabase) {
      setError('Supabase is not configured.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const existingSets = await supabase.from('sets').select('id,name,code')
      if (existingSets.error) throw new Error(`Could not check existing sets: ${existingSets.error.message}`)
      const duplicateName = (existingSets.data || []).some((set) => String(set.name || '').trim().toLocaleLowerCase() === setName.trim().toLocaleLowerCase())
      if (duplicateName) throw new Error('A set with that name already exists.')
      const codeMatches = setCode.trim() ? findSetCodeMatches(existingSets.data || [], setCode) : []
      if (codeMatches.length) throw new Error('A set with that code already exists, or another set uses an equivalent code format. Choose a unique set code.')
      const result = await supabase.from('sets').insert({
        id: globalThis.crypto.randomUUID(),
        name: setName.trim(),
        code: setCode.trim() || null,
        description: setDescription.trim() || null,
        created_at: new Date().toISOString(),
      })
      if (result.error) throw new Error(`Set was not saved: ${result.error.message}`)
      setSetName('')
      setSetCode('')
      setSetDescription('')
      setNotice('Set added.')
      onRefresh()
    } catch (setFailure) {
      setError(setFailure.message || 'Set was not saved. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="admin-view">
      <div className="admin-view-heading"><div><p className="eyebrow">COLLECTIONS AND SETS</p><h2>Organise the archive.</h2></div></div>
      {error && <div className="error-notice"><ShieldAlert size={15} /><span>{error}</span></div>}
      {notice && <div className="success-notice"><Check size={15} /><span>{notice}</span></div>}
      <div className="collection-columns">
        <div>
          <h3>Categories <span>{categories.length}</span></h3>
          {categories.length ? categories.map((item) => <p className="collection-row" key={item.id}><Layers size={15} />{item.name}</p>) : <p className="admin-muted">No categories are visible.</p>}
          <form className="collection-add-form" onSubmit={addCategory}>
            <label className="form-field"><span>New category</span><input required value={categoryName} onChange={(event) => setCategoryName(event.target.value)} /></label>
            <button className="button button--outline" type="submit" disabled={busy}>Add category</button>
          </form>
        </div>
        <div>
          <div className="collection-heading-row"><h3>Card sets <span>{sets.length}</span></h3><button className="button button--outline" type="button" onClick={importOfficialSets} disabled={importingSets}>{importingSets ? 'Adding sets…' : 'Add all OP, EB & PRB sets'}</button></div>
          <p className="admin-muted">Imports the English OP-01 to OP-18, EB-01 to EB-05 and PRB-01 to PRB-02 set list. Existing sets are kept and duplicates are skipped.</p>
          {sets.length ? sets.map((item) => <p className="collection-row" key={item.id}><Box size={15} />{item.name}{item.code ? ` · ${item.code}` : ''}</p>) : <p className="admin-muted">No sets are visible yet.</p>}
          <form className="collection-add-form" onSubmit={addSet}>
            <label className="form-field"><span>Set name</span><input required value={setName} onChange={(event) => setSetName(event.target.value)} /></label>
            <label className="form-field"><span>Set code</span><input value={setCode} onChange={(event) => setSetCode(event.target.value)} /></label>
            <label className="form-field"><span>Set description</span><textarea rows="3" value={setDescription} onChange={(event) => setSetDescription(event.target.value)} /></label>
            <button className="button button--outline" type="submit" disabled={busy}>Add set</button>
          </form>
        </div>
      </div>
      <p className="admin-muted">These forms use the confirmed categories and sets columns; existing RLS policies remain responsible for administrator authorization.</p>
    </section>
  )
}

function OrdersSection({ orders, orderItems, products, user, loading, error, action, onReload, onUpdateStatus, onRetryEmail, onStartConversation, onArchiveOrder }) {
  const pendingCount = orders.filter((order) => ['pending', 'processing'].includes(String(order.status).toLowerCase())).length
  const [emailBusy, setEmailBusy] = useState('')
  const [emailError, setEmailError] = useState('')
  const [emailNotice, setEmailNotice] = useState('')

  const retryEmail = async (orderId) => {
    setEmailBusy(String(orderId))
    setEmailError('')
    setEmailNotice('')
    try {
      const result = await onRetryEmail(orderId)
      setEmailNotice(result?.status === 'sent' ? 'Admin notification email sent.' : result?.message || 'Email notification status refreshed.')
    } catch (failure) {
      setEmailError(failure.message || 'The email notification could not be retried.')
    } finally {
      setEmailBusy('')
    }
  }

  return (
    <section className="admin-view">
      <div className="admin-view-heading"><div><p className="eyebrow">ORDERS</p><h2>Dispatch control</h2><p>Customer orders, pickup arrangements and private order messages.</p></div><button className="button button--outline" type="button" onClick={onReload}>Refresh orders</button></div>
      <div className="overview-metrics overview-metrics--compact">
        <Metric icon={ClipboardList} label="All orders" value={orders.length} />
        <Metric icon={AlertCircle} label="Needs attention" value={pendingCount} />
        <Metric icon={Check} label="Completed / picked up" value={orders.filter((order) => ['completed', 'shipped'].includes(String(order.status).toLowerCase())).length} />
      </div>
      {error && <div className="error-notice"><ShieldAlert size={15} /><span>{error}</span></div>}
      {emailError && <div className="error-notice"><ShieldAlert size={15} /><span>{emailError}</span></div>}
      {emailNotice && <div className="success-notice"><Check size={15} /><span>{emailNotice}</span></div>}
      {loading ? <div className="loading-state"><span className="loader" />Loading order book…</div> : orders.length ? (
        <div className="admin-order-list">
          {orders.map((order) => {
            const items = orderItems.filter((item) => String(item.order_id) === String(order.id))
            const emailStatus = String(order.admin_email_status || 'pending').toLowerCase()
            return (
              <article className="admin-order" key={order.id}>
                <div className="admin-order__top">
                  <div><span className="eyebrow">ORDER #{String(order.id).replace(/-/g, '').slice(-8).toUpperCase()}</span><strong>{formatMoney(order.total_amount ?? order.total ?? order.amount)}</strong></div>
                  <label className="select-field status-select"><span className="sr-only">Update order status</span><select value={order.status || 'pending'} disabled={action === order.id} onChange={(event) => onUpdateStatus(order.id, event.target.value)}><option value="pending">Pending</option><option value="processing">Processing</option><option value="shipped">Ready for pickup</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><ChevronDown size={15} /></label>
                </div>
                <div className="admin-order__meta">
                  <span>{order.created_at ? new Date(order.created_at).toLocaleString('en-GB') : 'Date not recorded'}</span>
                  <span>Customer: {order.customer_name || 'Archive customer'}</span>
                  {order.customer_email && <span><Mail size={13} /> {order.customer_email}</span>}
                  <span>{items.length} line items</span>
                  <span><MapPin size={13} /> Gibraltar local pickup</span>
                  <button className="button button--outline admin-order__message-button" type="button" disabled={!(order.user_id || order.customer_id || order.profile_id)} title="Open the customer conversation" onClick={() => onStartConversation?.(order.user_id || order.customer_id || order.profile_id, order.id)}>
                    <MessageCircle size={13} /> Message customer
                  </button>
                  {['cancelled','completed','shipped'].includes(String(order.status || '').toLowerCase()) && <button className="button button--outline order-archive-button" type="button" onClick={() => onArchiveOrder?.(order.id)}>Archive order</button>}
                </div>
                <div className="admin-order__email">
                  <div><strong>Admin email notification</strong><span className={emailStatus === 'sent' ? 'is-email-sent' : 'is-email-pending'}>{emailStatus === 'sent' ? 'Sent' : emailStatus === 'not_configured' ? 'Not configured' : emailStatus === 'failed' ? 'Failed' : emailStatus === 'sending' ? 'Sending…' : 'Pending'}</span></div>
                  {order.admin_email_sent_at && <small>Sent {new Date(order.admin_email_sent_at).toLocaleString('en-GB')}</small>}
                  {order.admin_email_error && <small className="form-error">{order.admin_email_error}</small>}
                  {emailStatus !== 'sent' && !['completed', 'cancelled'].includes(String(order.status).toLowerCase()) && (
                    <button className="button button--outline" type="button" disabled={emailBusy === String(order.id)} onClick={() => retryEmail(order.id)}>{emailBusy === String(order.id) ? 'Sending…' : 'Retry email notification'}</button>
                  )}
                </div>
                <div className="order-lines">{items.length ? items.map((item) => {
                  const product = products.find((entry) => String(entry.id) === String(item.product_id || item.card_id))
                  return <div className="order-line" key={item.id || `${item.order_id}-${item.product_id || item.card_id}`}><span>{product?.name || `Card ${item.product_id || item.card_id}`} <small>× {item.quantity}</small></span><strong>{formatMoney(Number(item.unit_price ?? item.price_at_purchase ?? 0) * Number(item.quantity || 0))}</strong></div>
                }) : <p className="order-lines__empty">No line items are available.</p>}</div>
                <OrderConversation order={order} user={user} />
              </article>
            )
          })}
        </div>
      ) : <EmptyAdminState icon={ClipboardList} heading="No orders to manage." text="New customer orders will appear here." />}
    </section>
  )
}

function CustomersSection({ customers, orders }) {
  const [directory, setDirectory] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const loadDirectory = async () => {
    if (!supabase) { setError('Supabase is not configured.'); setBusy(false); return }
    setBusy(true); setError('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('admin-customer-directory')
      if (invokeError) throw invokeError
      if (data?.error) throw new Error(data.error)
      setDirectory(Array.isArray(data?.customers) ? data.customers : [])
    } catch (failure) {
      setError(failure.message || 'The customer directory could not be loaded.')
    } finally { setBusy(false) }
  }

  useEffect(() => { loadDirectory() }, [])
  const orderCounts = useMemo(() => {
    const counts = new Map()
    orders.forEach((order) => {
      const id = order.user_id || order.customer_id || order.profile_id
      if (id) counts.set(String(id), (counts.get(String(id)) || 0) + 1)
    })
    return counts
  }, [orders])
  const visible = directory.filter((customer) => {
    const value = `${customer.display_name || ''} ${customer.email || ''} ${customer.id || ''}`.toLowerCase()
    return value.includes(query.toLowerCase())
  })

  return (
    <section className="admin-view">
      <div className="admin-view-heading"><div><p className="eyebrow">CUSTOMERS</p><h2>Customer directory.</h2><p>Registered account details and recent sign-in activity.</p></div><button className="button button--outline" type="button" onClick={loadDirectory} disabled={busy}>Refresh directory</button></div>
      <div className="admin-security-note"><ShieldAlert size={16} /><span>Registered email and last sign-in are retrieved by an administrator-only Edge Function. Passwords and password hashes are never returned or displayed.</span></div>
      <label className="search-field admin-product-search"><Search size={16} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer name or email…" /></label>
      {error && <div className="error-notice"><ShieldAlert size={15} /><span>{error}</span></div>}
      {busy ? <div className="loading-state"><span className="loader" />Loading customer directory…</div> : visible.length ? (
        <div className="customer-list customer-directory-list">{visible.map((customer) => {
          const count = orderCounts.get(String(customer.id)) || 0
          return <article key={customer.id}>
            <span className="customer-avatar"><Users size={16} /></span>
            <div className="customer-directory__details">
              <strong>{customer.display_name || 'Name not provided'}</strong>
              <span><Mail size={13} /> {customer.email || 'No email recorded'}</span>
              <span>Last login: {customer.last_sign_in_at ? new Date(customer.last_sign_in_at).toLocaleString('en-GB') : 'Never signed in / not recorded'}</span>
              <span>Joined: {customer.created_at ? new Date(customer.created_at).toLocaleDateString('en-GB') : 'Not recorded'} · {count} order{count === 1 ? '' : 's'}</span>
            </div>
          </article>
        })}</div>
      ) : <EmptyAdminState icon={Users} heading="No customer accounts found." text="Registered customer accounts will appear here once the directory is available." />}
      <p className="admin-muted">{directory.length} registered customer account{directory.length === 1 ? '' : 's'} returned. This view does not expose credentials.</p>
    </section>
  )
}

function AccountRecoveryInbox() {
  const [requests, setRequests] = useState([])
  const [busy, setBusy] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [drafts, setDrafts] = useState({})

  const loadRequests = async () => {
    if (!supabase) { setError('Supabase is not configured.'); setBusy(false); return }
    setBusy(true); setError('')
    try {
      const { data, error: queryError } = await supabase.from('account_recovery_requests')
        .select('id,display_name,contact_email,details,status,admin_response,created_at,resolved_at')
        .order('created_at', { ascending: false })
      if (queryError) throw queryError
      setRequests(data || [])
      setDrafts((current) => Object.fromEntries((data || []).map((request) => [request.id, {
        status: request.status || 'pending',
        response: current[request.id]?.response ?? request.admin_response ?? '',
      }])))
    } catch (failure) {
      setError(failure.message || 'The recovery inbox could not be loaded. Confirm the account recovery migration is applied in the Testing project.')
    } finally { setBusy(false) }
  }

  useEffect(() => { loadRequests() }, [])

  const saveRequest = async (request) => {
    const draft = drafts[request.id] || {}
    setSavingId(request.id); setError(''); setNotice('')
    try {
      const status = draft.status || 'pending'
      const { error: updateError } = await supabase.from('account_recovery_requests').update({
        status,
        admin_response: String(draft.response || '').trim() || null,
        resolved_at: ['resolved', 'closed'].includes(status) ? (request.resolved_at || new Date().toISOString()) : null,
      }).eq('id', request.id)
      if (updateError) throw updateError
      setNotice(`Recovery request from ${request.display_name} updated.`)
      await loadRequests()
    } catch (failure) {
      setError(failure.message || 'The recovery request could not be saved.')
    } finally { setSavingId('') }
  }

  return (
    <section className="admin-view">
      <div className="admin-view-heading"><div><p className="eyebrow">ACCOUNT RECOVERY</p><h2>Forgotten email requests.</h2><p>Review customer requests and record a response or resolution.</p></div><button className="button button--outline" type="button" onClick={loadRequests} disabled={busy}>Refresh inbox</button></div>
      <div className="admin-security-note"><ShieldAlert size={16} /><span>Verify the requester’s identity before disclosing an account email or changing account details. Never ask for or reveal a password. Responses are recorded here; this inbox does not automatically email the customer.</span></div>
      {error && <div className="error-notice"><ShieldAlert size={15} /><span>{error}</span></div>}
      {notice && <div className="success-notice"><Check size={15} /><span>{notice}</span></div>}
      {busy ? <div className="loading-state"><span className="loader" />Loading recovery requests…</div> : requests.length ? (
        <div className="admin-order-list">{requests.map((request) => {
          const draft = drafts[request.id] || { status: request.status || 'pending', response: request.admin_response || '' }
          return <article className="admin-order account-recovery-request" key={request.id}>
            <div className="admin-order__top"><div><span className="eyebrow">REQUEST · {new Date(request.created_at).toLocaleString('en-GB')}</span><strong>{request.display_name}</strong><span>{request.contact_email}</span></div><span className="admin-role">{request.status}</span></div>
            {request.details && <p>{request.details}</p>}
            <label className="form-field"><span>Request status</span><select value={draft.status} onChange={(event) => setDrafts((current) => ({ ...current, [request.id]: { ...draft, status: event.target.value } }))}><option value="pending">Pending</option><option value="reviewing">Reviewing</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></label>
            <label className="form-field"><span>Admin notes / response (saved to this request)</span><textarea rows="3" maxLength={2000} value={draft.response} onChange={(event) => setDrafts((current) => ({ ...current, [request.id]: { ...draft, response: event.target.value } }))} placeholder="Record identity checks, actions taken or the response sent to the customer…" /></label>
            <button className="button button--gold" type="button" disabled={savingId === request.id} onClick={() => saveRequest(request)}>{savingId === request.id ? 'Saving…' : 'Save request update'}</button>
          </article>
        })}</div>
      ) : <EmptyAdminState icon={Inbox} heading="No recovery requests yet." text="Customer forgotten-email requests will appear here." />}
    </section>
  )
}

function CustomisationSection({ products, settings, settingsError, onSave }) {
  const [draft, setDraft] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [panel, setPanel] = useState('homepage')
  const sections = [['trust','Trust strip'],['featured','Featured cards'],['browse','Shop callout'],['values','Archive values'],['shipping','Pickup information']]
  const update = (key, value) => { setDraft((current) => ({ ...current, [key]: value })); setError(''); setNotice('') }
  const toggleFeaturedProduct = (id) => {
    const current = draft.featured_product_ids || []
    update('featured_product_ids', current.includes(String(id)) ? current.filter((item) => item !== String(id)) : [...current, String(id)])
  }
  const toggleSection = (key) => {
    const current = draft.homepage_sections || []
    update('homepage_sections', current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
  }
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try { await onSave(draft); setNotice('Your storefront changes have been saved and published.') }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  const resetAppearance = () => {
    setDraft((current) => ({ ...current, theme_preset:'original', site_background:'#11110f', site_text:'#e7e1d3', site_heading:'#e7e1d3', site_accent:'#c9a866', site_divider:'#c9a866', site_button_text:'#18150e', site_font_scale:'100', card_image_filter:'original', card_image_fit:'cover', storefront_background_image:'', homepage_background_image:'', homepage_background_position:'center center', announcement_enabled:true }))
    setNotice('Appearance controls reset to the original look. Save to publish this reset.')
  }
  const field = (label, key, type='text', placeholder='') => <label className="form-field" key={key}><span>{label}</span><input type={type} value={draft[key] ?? ''} placeholder={placeholder} onChange={(event) => update(key,event.target.value)} /></label>
  return (
    <section className="admin-view customisation-view">
      <div className="admin-view-heading"><div><p className="eyebrow">WEBSITE CUSTOMISATION</p><h2>Make the archive feel new.</h2><p className="admin-muted">Refresh the customer-facing storefront without changing inventory or admin controls.</p></div></div>
      {settingsError && <div className="error-notice"><ShieldAlert size={15}/><span>Website settings are not ready in Supabase: {settingsError}</span></div>}
      {error && <div className="error-notice"><ShieldAlert size={15}/><span>{error}</span></div>}
      {notice && <div className="success-notice"><Check size={15}/><span>{notice}</span></div>}
      <form className="customisation-form" onSubmit={save}>
        <div className="customisation-console">
          <label className="form-field"><span>Choose a website area</span><select value={panel} onChange={(event)=>setPanel(event.target.value)}>
            <option value="homepage">Homepage Customisation</option><option value="archive">Archive / Shop Customisation</option><option value="colours">Colours & Typography</option><option value="images">Images & Visual Effects</option>
          </select></label>
          <p className="admin-muted">Choose a section to reveal its controls. Your admin panel is not affected.</p>
        </div>
        {panel === 'homepage' && <>
          <div className="customisation-group"><p className="eyebrow">HOMEPAGE CONTENT & ANNOUNCEMENTS</p>
            {field('Homepage heading','homepage_heading')}
            <label className="form-field"><span>Homepage description</span><textarea rows="4" value={draft.homepage_description || ''} onChange={(event)=>update('homepage_description',event.target.value)}/></label>
            {field('Homepage background image URL (optional)','homepage_background_image','url','https://…')}
            {field('Announcement headline','announcement_headline')}
            {field('Announcement message','announcement_text')}
            <label className="check-field"><input type="checkbox" checked={draft.announcement_enabled !== false} onChange={(event)=>update('announcement_enabled',event.target.checked)}/><span>Show announcement bar</span></label>
          </div>
          <div className="customisation-group"><p className="eyebrow">FEATURED CARDS & CARD OF THE WEEK</p>
            <label className="form-field"><span>Card of the Week</span><select value={draft.card_of_the_week_product_id || ''} onChange={(event)=>update('card_of_the_week_product_id',event.target.value)}><option value="">Use the first featured card</option>{products.map((p)=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
            <div className="customisation-product-list">{products.map((p)=><label className="check-field" key={p.id}><input type="checkbox" checked={(draft.featured_product_ids || []).includes(String(p.id))} onChange={()=>toggleFeaturedProduct(p.id)}/><span>{p.name}</span></label>)}</div>
          </div>
          <div className="customisation-group"><p className="eyebrow">SHOW OR HIDE HOMEPAGE SECTIONS</p><div className="customisation-section-list">{sections.map(([key,label])=><label className="check-field" key={key}><input type="checkbox" checked={(draft.homepage_sections || []).includes(key)} onChange={()=>toggleSection(key)}/><span>{label}</span></label>)}</div></div>
        </>}
        {panel === 'archive' && <div className="customisation-group"><p className="eyebrow">ARCHIVE PAGE CONTENT & CARD LAYOUT</p>
          {field('Archive heading','archive_heading')}
          <label className="form-field"><span>Archive introduction</span><textarea rows="3" value={draft.archive_description || ''} onChange={(event)=>update('archive_description',event.target.value)}/></label>
          <label className="form-field"><span>Card image fit</span><select value={draft.card_image_fit || 'cover'} onChange={(event)=>update('card_image_fit',event.target.value)}><option value="cover">Fill card area</option><option value="contain">Show full image</option></select></label>
          <label className="form-field"><span>Archive card image effect</span><select value={draft.card_image_filter || 'original'} onChange={(event)=>update('card_image_filter',event.target.value)}><option value="original">Original colour</option><option value="grayscale">Black & white</option><option value="sepia">Vintage sepia</option><option value="contrast">High contrast</option><option value="soft">Soft / muted</option></select></label>
          <p className="admin-muted">Effects change the display only; original uploaded card photographs remain untouched.</p>
        </div>}
        {panel === 'colours' && <div className="customisation-group"><p className="eyebrow">COLOURS & TYPOGRAPHY</p>
          <label className="form-field"><span>Theme preset</span><select value={draft.theme_preset || 'original'} onChange={(event)=>{const v=event.target.value; update('theme_preset',v); const themes={original:['#11110f','#e7e1d3','#e7e1d3','#c9a866','#c9a866','#18150e'],ocean:['#0d1b22','#e5f0ef','#f0f5ee','#55b9c2','#55b9c2','#071619'],parchment:['#e8dfc9','#28251e','#242018','#9a6b32','#9a6b32','#fff8e9']}; if(themes[v]) {const t=themes[v]; update('theme_preset',v); update('site_background',t[0]); update('site_text',t[1]); update('site_heading',t[2]); update('site_accent',t[3]); update('site_divider',t[4]); update('site_button_text',t[5]);}}}><option value="original">Original Grand Line</option><option value="ocean">Deep Ocean</option><option value="parchment">Antique Parchment</option><option value="custom">Custom colours</option></select></label>
          {field('Website background','site_background','color')}{field('Main text','site_text','color')}{field('Headings','site_heading','color')}{field('Highlights & buttons','site_accent','color')}{field('Divider lines & borders','site_divider','color')}{field('Button text','site_button_text','color')}
          <label className="form-field"><span>Overall font size: {draft.site_font_scale || '100'}%</span><input type="range" min="85" max="120" value={Number(draft.site_font_scale || 100)} onChange={(event)=>update('site_font_scale',event.target.value)}/></label>
        </div>}
        {panel === 'images' && <div className="customisation-group"><p className="eyebrow">IMAGES, BACKGROUNDS & EFFECTS</p>
          {field('Storefront background image URL (optional)','storefront_background_image','url','https://…')}
          <label className="form-field"><span>Background image position</span><select value={draft.homepage_background_position || 'center center'} onChange={(event)=>update('homepage_background_position',event.target.value)}><option value="center center">Centre</option><option value="center top">Top</option><option value="center bottom">Bottom</option><option value="left center">Left</option><option value="right center">Right</option></select></label>
          <label className="form-field"><span>Card of the Week image effect</span><select value={draft.card_image_filter || 'original'} onChange={(event)=>update('card_image_filter',event.target.value)}><option value="original">Original colour</option><option value="grayscale">Black & white</option><option value="sepia">Vintage sepia</option><option value="contrast">High contrast</option><option value="soft">Soft / muted</option></select></label>
          <p className="admin-muted">Use direct HTTPS image URLs. Background images never replace your stored card photos.</p>
        </div>}
        <div className="customisation-form__footer"><div><p>Saving publishes these settings to the customer-facing website only.</p><button className="button button--outline" type="button" onClick={resetAppearance}>Reset appearance to original</button></div><button className="button button--gold" type="submit" disabled={busy || Boolean(settingsError)}>{busy?'Publishing…':'Save website settings'} <ArrowRight size={15}/></button></div>
      </form>
    </section>
  )
}
function SettingsSection({ user }) {
  return (
    <section className="admin-view">
      <div className="admin-view-heading"><div><p className="eyebrow">SETTINGS</p><h2>Storage and access.</h2></div></div>
      <div className="settings-card"><span className="settings-card__icon"><Camera size={18} /></span><div><strong>Card image storage</strong><p>Expected bucket: <code>product-card-images</code></p><span>Read-only discovery found no bucket visible to the publishable key. Upload stays disabled until an authorised bucket and policies are configured.</span></div></div>
      <div className="settings-card"><span className="settings-card__icon"><ShieldAlert size={18} /></span><div><strong>Row Level Security</strong><p>Admin role verified for this session.</p><span>Storage and inventory writes must still be enforced by database and Storage RLS policies; client-side checks are not a security boundary.</span></div></div>
      <div className="settings-card"><span className="settings-card__icon"><Users size={18} /></span><div><strong>Signed-in administrator</strong><p>{user.email || user.id}</p><span>No service-role key is used in this browser app.</span></div></div>
    </section>
  )
}

function EmptyAdminState({ icon: Icon, heading, text }) {
  return <div className="empty-admin-state"><Icon size={24} /><h3>{heading}</h3><p>{text}</p></div>
}

function formatMoney(value) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(value) || 0)
}
