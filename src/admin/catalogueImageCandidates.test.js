import test from 'node:test'
import assert from 'node:assert/strict'
import { getCatalogueImageCandidates } from './catalogueImageCandidates.js'

test('keeps a saved reference first and tries all catalogue image candidates in order', () => {
  const match = {
    imageUrl: '/_card-image/bandai/jp/OP16-098.png',
    imageUrls: ['/_card-image/bandai/jp/OP16-098.png', 'https://www.onepiece-cardgame.com/images/cardlist/card/OP16-098.png'],
    fallbackImageUrl: 'https://www.onepiece-cardgame.com/images/cardlist/card/OP16-098.png',
  }
  assert.deepEqual(getCatalogueImageCandidates(match, 'https://saved.example/yamato.png'), [
    'https://saved.example/yamato.png',
    '/_card-image/bandai/jp/OP16-098.png',
    'https://www.onepiece-cardgame.com/images/cardlist/card/OP16-098.png',
  ])
})

test('omits empty and duplicate candidate URLs', () => {
  assert.deepEqual(getCatalogueImageCandidates({ imageUrls: ['', '/sample.png', '/sample.png'], imageUrl: '/sample.png' }), ['/sample.png'])
})

test('returns a saved reference when the catalogue lookup has no match', () => {
  assert.deepEqual(getCatalogueImageCandidates(null, '/saved.png'), ['/saved.png'])
})
