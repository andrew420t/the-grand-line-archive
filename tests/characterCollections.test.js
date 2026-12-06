import test from 'node:test'
import assert from 'node:assert/strict'
import { CHARACTER_COLLECTIONS, matchesCharacter } from '../src/characterCollectionData.js'
import { WANTED_POSTER_AVATARS } from '../src/account/wantedPosterAvatars.js'

test('character collection options are backed by the homepage wanted-poster list', () => {
  assert.ok(CHARACTER_COLLECTIONS.some((character) => character.key === 'ace' && character.label === 'Portgas D. Ace'))
  assert.ok(CHARACTER_COLLECTIONS.some((character) => character.key === 'brook'))
  assert.ok(CHARACTER_COLLECTIONS.some((character) => character.key === 'jinbe'))
  assert.ok(CHARACTER_COLLECTIONS.some((character) => character.key === 'buggy'))
})

test('character collection catalogue contains no sparse entries or duplicate keys', () => {
  assert.ok(CHARACTER_COLLECTIONS.every((character) => character && character.key && character.label))
  const keys = CHARACTER_COLLECTIONS.map((character) => character.key)
  assert.equal(new Set(keys).size, keys.length)
})

test('every homepage wanted poster has a matching character collection option', () => {
  const collectionKeys = new Set(CHARACTER_COLLECTIONS.map((character) => character.key))
  const missing = WANTED_POSTER_AVATARS.filter((poster) => !collectionKeys.has(poster.key)).map((poster) => poster.key)
  assert.deepEqual(missing, [])
})

test('an explicit character assignment controls collection membership', () => {
  const ace = CHARACTER_COLLECTIONS.find((character) => character.key === 'ace')
  const luffy = CHARACTER_COLLECTIONS.find((character) => character.key === 'luffy')
  const product = { name: 'Special Character Card', raw: { character_collection_key: 'ace' } }
  assert.equal(matchesCharacter(product, ace), true)
  assert.equal(matchesCharacter(product, luffy), false)
})

test('unassigned legacy cards retain name-based collection matching', () => {
  const ace = CHARACTER_COLLECTIONS.find((character) => character.key === 'ace')
  const product = { name: 'Portgas D. Ace', raw: {} }
  assert.equal(matchesCharacter(product, ace), true)
})

test('an explicitly cleared assignment falls back to legacy matching', () => {
  const ace = CHARACTER_COLLECTIONS.find((character) => character.key === 'ace')
  const product = { name: 'Portgas D. Ace', raw: { character_collection_key: '' } }
  assert.equal(matchesCharacter(product, ace), true)
})
