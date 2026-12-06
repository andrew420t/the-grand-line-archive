import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Archive, Search } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { WANTED_POSTER_AVATARS } from './account/wantedPosterAvatars'

export const CHARACTER_COLLECTIONS = [
  { key: 'luffy', label: 'Monkey D. Luffy', terms: ['monkey d. luffy', 'luffy', 'モンキー・d・ルフィ', 'モンキーdルフィ'] },
  { key: 'zoro', label: 'Roronoa Zoro', terms: ['roronoa zoro', 'zoro', 'ロロノア・ゾロ', 'ロロノアゾロ'] },
  { key: 'nami', label: 'Nami', terms: ['nami', 'ナミ'] },
  { key: 'sanji', label: 'Vinsmoke Sanji', terms: ['vinsmoke sanji', 'sanji', 'サンジ'] },
  { key: 'law', label: 'Trafalgar Law', terms: ['trafalgar law', 'trafalgar d. water law', 'law', 'トラファルガー・ロー', 'トラファルガーロー'] },
  { key: 'ace', label: 'Portgas D. Ace', terms: ['portgas d. ace', 'portgas d ace', 'ace', 'ポートガス・d・エース', 'ポートガスdエース'] },
  { key: 'shanks', label: 'Shanks', terms: ['red-haired shanks', 'shanks', 'シャンクス'] },
  { key: 'robin', label: 'Nico Robin', terms: ['nico robin', 'robin', 'ニコ・ロビン', 'ニコロビン'] },
  { key: 'hancock', label: 'Boa Hancock', terms: ['boa hancock', 'hancock', 'ボア・ハンコック'] },
  { key: 'blackbeard', label: 'Marshall D. Teach', terms: ['marshall d. teach', 'blackbeard', 'teach', 'マーシャル・d・ティーチ'] },
  { key: 'buggy', label: 'Buggy', terms: ['buggy', 'バギー'] },
  { key: 'roger', label: 'Gol D. Roger', terms: ['gol d. roger', 'gol d roger', 'roger', 'ゴール・d・ロジャー'] },
  { key: 'chopper', label: 'Tony Tony Chopper', terms: ['tony tony chopper', 'chopper', 'トニートニー・チョッパー'] },
  { key: 'usopp', label: 'Usopp', terms: ['god usopp', 'usopp', 'ウソップ'] },
  { key: 'sabo', label: 'Sabo', terms: ['sabo', 'サボ'] },
  { key: 'doflamingo', label: 'Donquixote Doflamingo', terms: ['donquixote doflamingo', 'doflamingo', 'ドンキホーテ・ドフラミンゴ'] },
  { key: 'whitebeard', label: 'Edward Newgate · Whitebeard', terms: ['edward newgate', 'whitebeard', 'newgate', 'エドワード・ニューゲート', '白ひげ'] },
  { key: 'franky', label: 'Franky', terms: ['franky', 'フランキー'] },
  { key: 'brook', label: 'Brook', terms: ['soul king brook', 'brook', 'ブルック'] },
  { key: 'jinbe', label: 'Jinbe', terms: ['jinbe', 'jimbei', 'jinbei', 'ジンベエ'] },
  { key: 'kaido', label: 'Kaido', terms: ['kaido', 'kaidou', 'カイドウ'] },
]

const posterByKey = new Map(WANTED_POSTER_AVATARS.map((poster) => [poster.key, poster]))
const formatPrice = (value) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(value) || 0)

function matchesCharacterName(product, terms) {
  const searchable = [product.name, product.raw?.name, product.raw?.card_name, product.raw?.character, product.raw?.character_name]
    .filter(Boolean)
    .join(' ').toLocaleLowerCase()
  return terms.some((term) => searchable.includes(term.toLocaleLowerCase()))
}

export function matchesCharacter(product, character) {
  const assignedKey = String(product?.raw?.character_collection_key || product?.character_collection_key || '').trim()
  if (assignedKey) return assignedKey === character.key
  return matchesCharacterName(product, character.terms)
}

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
    () => character ? products.filter((product) => matchesCharacter(product, character.terms)) : [],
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
