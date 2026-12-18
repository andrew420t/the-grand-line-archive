import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, ArrowDownWideNarrow, BookOpen, Check, Filter, LoaderCircle, PackagePlus, RefreshCw, Search, SlidersHorizontal } from 'lucide-react'
import { getCatalogueImageGallery } from './cardCatalogue'
import CatalogueReferenceImage from './CatalogueReferenceImage'
import './SampleLibraryPanel.css'

const ALL_FILTERS = {
  query: '',
  cardNumberSuffix: '',
  set: 'all',
  color: 'all',
  rarity: 'all',
  cardType: 'all',
  language: 'all',
  sortBy: 'card-number-asc',
}

export default function SampleLibraryPanel({ onUsePrinting }) {
  const [filters, setFilters] = useState(ALL_FILTERS)
  const [items, setItems] = useState([])
  const [options, setOptions] = useState({ sets: [], colors: [], rarities: [], cardTypes: [], languages: [] })
  const [total, setTotal] = useState(0)
  const [nextOffset, setNextOffset] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  const load = useCallback(async (offset = 0) => {
    const id = ++requestId.current
    if (offset === 0) setLoading(true)
    else setLoadingMore(true)
    setError('')
    try {
      const page = await getCatalogueImageGallery({
        offset,
        limit: 60,
        query: filters.query,
        cardNumberSuffix: filters.cardNumberSuffix,
        set: filters.set,
        color: filters.color,
        rarity: filters.rarity,
        cardType: filters.cardType,
        language: filters.language,
        sortBy: filters.sortBy,
      })
      if (id !== requestId.current) return
      setItems((current) => offset === 0
        ? page.items
        : [...new Map([...current, ...page.items].map((item) => [item.id, item])).values()])
      setOptions(page.filters || { sets: [], colors: [], rarities: [], cardTypes: [], languages: [] })
      setTotal(page.total || 0)
      setNextOffset(page.nextOffset ?? null)
    } catch (loadError) {
      if (id === requestId.current) setError(loadError.message || 'The sample catalogue could not be loaded.')
    } finally {
      if (id === requestId.current) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [filters])

  useEffect(() => {
    load(0)
    return () => { requestId.current += 1 }
  }, [load])

  const changeFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }))
  const clearFilters = () => setFilters(ALL_FILTERS)
  const filterSelect = (label, key, values, allLabel) => (
    <label className="form-field sample-library__filter" key={key}>
      <span>{label}</span>
      <select value={filters[key]} onChange={(event) => changeFilter(key, event.target.value)}>
        <option value="all">{allLabel}</option>
        {(values || []).map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  )

  return (
    <section className="admin-view sample-library">
      <div className="admin-view-heading">
        <div>
          <p className="eyebrow"><BookOpen size={14} /> REFERENCE CATALOGUE</p>
          <h2>Sample <em>Library.</em></h2>
          <p>Browse the card printings used by card lookup and scanning. Filter a set, find the physical card, then use its verified reference details to create a product.</p>
        </div>
        <button className="button button--outline" type="button" onClick={() => load(0)} disabled={loading}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="sample-library__filters">
        <div className="sample-library__search form-field">
          <span>Search card name or number</span>
          <div className="sample-library__search-input">
            <Search size={16} />
            <input value={filters.query} onChange={(event) => changeFilter('query', event.target.value)} placeholder="e.g. OP15-001 / Monkey D. Luffy" />
          </div>
        </div>
        <div className="sample-library__number-search form-field">
          <span>Quick card number · last three digits</span>
          <div className="sample-library__search-input">
            <Search size={16} />
            <input
              inputMode="numeric"
              maxLength={3}
              value={filters.cardNumberSuffix}
              onChange={(event) => changeFilter('cardNumberSuffix', event.target.value.replace(/\\D/g, '').slice(0, 3))}
              placeholder={filters.set === 'all' ? 'Select a set, then enter 001' : `${filters.set} · e.g. 001`}
              aria-label="Last three digits of card number"
            />
          </div>
          <small>Choose an OP or EB set below, then enter only the three digits after the dash.</small>
        </div>
        <div className="sample-library__filter-grid">
          {filterSelect('Set', 'set', options.sets, 'All sets')}
          {filterSelect('Colour', 'color', options.colors, 'All colours')}
          {filterSelect('Rarity', 'rarity', options.rarities, 'All rarities')}
          {filterSelect('Card type', 'cardType', options.cardTypes, 'All card types')}
          {filterSelect('Language', 'language', options.languages, 'All languages')}
          <label className="form-field sample-library__filter">
            <span>Sort</span>
            <select value={filters.sortBy} onChange={(event) => changeFilter('sortBy', event.target.value)}>
              <option value="card-number-asc">Card number · A–Z</option>
              <option value="card-number-desc">Card number · Z–A</option>
            </select>
          </label>
        </div>
        <div className="sample-library__filter-footer">
          <span><SlidersHorizontal size={14} /> Filters combine together</span>
          <button className="text-button" type="button" onClick={clearFilters}>Clear all filters</button>
        </div>
      </div>

      <div className="sample-library__results-heading">
        <div><strong>{total.toLocaleString()} sample printings</strong><span>{filters.set === 'all' ? 'Across all available sets' : 'Filtered to ' + filters.set}</span></div>
        <span>{items.length.toLocaleString()} loaded</span>
      </div>

      {error && <div className="error-notice"><AlertCircle size={16} /><span>{error}</span></div>}
      {loading ? (
        <div className="sample-library__loading"><LoaderCircle size={22} /> Loading sample printings…</div>
      ) : items.length === 0 ? (
        <div className="sample-library__empty"><Filter size={24} /><strong>No sample cards match these filters.</strong><span>Try clearing one or more filters.</span></div>
      ) : (
        <div className="sample-library__grid">
          {items.map((item) => (
            <article className="sample-library-card" key={item.id}>
              <div className="sample-library-card__image">
                {item.imageUrl
                  ? <CatalogueReferenceImage match={{ ...item, imageUrl: item.imageUrl }} className="sample-library-card__art" />
                  : <div className="sample-library-card__no-image">No sample image</div>}
              </div>
              <div className="sample-library-card__details">
                <strong>{item.name || item.cardNumber || 'Unknown card'}</strong>
                <span>{item.cardNumber || 'No card number'} · {item.setCode || 'Set unassigned'}</span>
                <span>{item.colors || 'Colour not listed'} · {item.rarity || 'Rarity not listed'}</span>
                <span>{item.category || 'Card type not listed'} · {item.language || 'Language unknown'}</span>
                {item.variant && <small>{item.variant}</small>}
              </div>
              <button className="button button--gold sample-library-card__action" type="button" onClick={() => onUsePrinting(item)}>
                <PackagePlus size={14} /> Use printing information
              </button>
            </article>
          ))}
        </div>
      )}

      {nextOffset !== null && (
        <div className="sample-library__load-more">
          <button className="button button--outline" type="button" disabled={loadingMore} onClick={() => load(nextOffset)}>
            {loadingMore ? <><LoaderCircle size={14} /> Loading…</> : <><ArrowDownWideNarrow size={14} /> Load more sample cards</>}
          </button>
        </div>
      )}
      <p className="admin-muted sample-library__note"><Check size={13} /> Reference records are read-only. Choosing a printing only prefills the product editor; inventory is created only when you explicitly save it.</p>
    </section>
  )
}
