import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Archive, Search } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { WANTED_POSTER_AVATARS } from './account/wantedPosterAvatars'
import { CHARACTER_COLLECTIONS, matchesCharacter } from './characterCollectionData'
export { CHARACTER_COLLECTIONS, matchesCharacter }

const posterByKey = new Map(WANTED_POSTER_AVATARS.map((poster) => [poster.key, poster]))
const formatPrice = (value) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(value) || 0)

function CharacterPoster({ character }) {
  const poster = posterByKey.get(character.key)
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(poster?.imageUrl) && !failed
  return (
    <span className={`character-collections__poster ${showImage ? '' : 'character-collections__poster--fallback'}`}>
      {showImage ? (
        <img src={poster.imageUrl} alt={`${character.label} wanted poster`} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="character-collections__poster-fallback">
          <small>WANTED</small><strong>{character.label}</strong><small>DEAD OR ALIVE</small>
        </span>
      )}
    </span>
  )
}

export function CharacterCollections({ products }) {
  return (
    <section className="character-collections page-width" aria-labelledby="character-collections-title">
      <div className="character-collections__heading">
        <div><p className="eyebrow">CHOOSE YOUR CREW</p><h2 id="character-collections-title">Popular character <em>collections.</em></h2></div>
        <p>Browse the vault by the legends you collect.</p>
      </div>
      <div className="character-collections__grid">
        {CHARACTER_COLLECTIONS.map((character) => {
          const count = products.filter((product) => matchesCharacter(product, character)).length
          return (
            <Link className="character-collections__item" key={character.key} to={`/character/${character.key}`}>
              <CharacterPoster character={character} />
              <span className="character-collections__label">{character.label}</span>
              <span className="character-collections__meta">{count} {count === 1 ? 'card' : 'cards'} <ArrowRight size={12} /></span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

export function CharacterArchivePage({ products }) {
  const { characterKey } = useParams()
  const location = useLocation()
  const character = CHARACTER_COLLECTIONS.find((item) => item.key === characterKey)
  const matchingProducts = useMemo(
    () => character ? products.filter((product) => matchesCharacter(product, character)) : [],
    [products, character],
  )

  if (!character) {
    return <main className="character-archive page-width"><Link className="text-link" to="/">← Back to the homepage</Link><h1>Collection not found.</h1><Link className="button button--gold" to="/shop">Browse the archive</Link></main>
  }

  return (
    <main className="character-archive page-width">
      <Link className="character-archive__back" to="/"><ArrowLeft size={15} /> Back to the homepage</Link>
      <header className="character-archive__hero">
        <CharacterPoster character={character} />
        <div><p className="eyebrow"><Archive size={13} /> CHARACTER COLLECTION</p><h1>{character.label}</h1><p>Cards featuring {character.label}, gathered from the Grand Line Archive.</p><span className="character-archive__count">{matchingProducts.length} {matchingProducts.length === 1 ? 'card' : 'cards'} in this collection</span></div>
      </header>
      {matchingProducts.length ? (
        <div className="character-archive__grid">
          {matchingProducts.map((product) => (
            <Link className="character-archive-card" key={product.id} to={`/product/${encodeURIComponent(product.id)}`} state={{ from: location.pathname }}>
              <span className="character-archive-card__image">{product.image ? <img src={product.image} alt={product.name} loading="lazy" /> : <Archive size={28} />}</span>
              <span className="character-archive-card__body"><small>{product.setCode || product.setName || product.category}</small><strong>{product.name}</strong>{product.raw?.card_number && <small>{product.raw.card_number}</small>}<span className="character-archive-card__price">{formatPrice(product.price)}</span><b>View card <ArrowRight size={12} /></b></span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="character-archive__empty"><Search size={25} /><h2>No {character.label} cards are in the public archive yet.</h2><p>When matching cards are posted to the Archive, they will appear here automatically.</p><Link className="button button--outline" to="/shop">Browse all cards <ArrowRight size={15} /></Link></div>
      )}
    </main>
  )
}
