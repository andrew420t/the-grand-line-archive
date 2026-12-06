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
  { key: 'kaido', label: 'Kaido', terms: ['kaido', 'kaidou', 'カイドウ'] },,

  { key: 'mihawk', label: 'Dracule Mihawk', terms: ['dracule mihawk', 'mihawk', 'ジュラキュール・ミホーク'] },
  { key: 'crocodile', label: 'Sir Crocodile', terms: ['sir crocodile', 'crocodile', 'クロコダイル'] },
  { key: 'kuma', label: 'Bartholomew Kuma', terms: ['bartholomew kuma', 'kuma', 'バーソロミュー・くま', 'バーソロミュー・クマ'] },
  { key: 'moria', label: 'Gecko Moria', terms: ['gecko moria', 'moria', 'ゲッコー・モリア'] },
  { key: 'weevil', label: 'Edward Weevil', terms: ['edward weevil', 'weevil', 'エドワード・ウィーブル'] },
  { key: 'big-mom', label: 'Charlotte Linlin', terms: ['charlotte linlin', 'big mom', 'big-mom', 'リンリン', 'シャーロット・リンリン'] },
  { key: 'akainu', label: 'Sakazuki · Akainu', terms: ['sakazuki', 'akainu', 'サカズキ', '赤犬'] },
  { key: 'kizaru', label: 'Borsalino · Kizaru', terms: ['borsalino', 'kizaru', 'ボルサリーノ', '黄猿'] },
  { key: 'kuzan', label: 'Kuzan · Aokiji', terms: ['kuzan', 'aokiji', 'クザン', '青雉'] },
  { key: 'fujitora', label: 'Issho · Fujitora', terms: ['issho', 'fujitora', 'イッショウ', '藤虎'] },
  { key: 'ryokugyu', label: 'Aramaki · Green Bull', terms: ['aramaki', 'ryokugyu', 'green bull', 'アラマキ', '緑牛'] },
  { key: 'sengoku', label: 'Sengoku', terms: ['sengoku', 'センゴク'] },
]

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
