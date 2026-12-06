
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
