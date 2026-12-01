import assert from 'node:assert/strict'
import test from 'node:test'
import { getCatalogueImageFailureNextState } from '../src/admin/catalogueReferenceImageFallback.js'

test('tries each catalogue image candidate before saved-image fallback', () => {
  assert.deepEqual(
    getCatalogueImageFailureNextState({ imageIndex: 0, candidateCount: 3 }),
    { imageIndex: 1, useMemory: false, rememberedFailed: false },
  )
  assert.deepEqual(
    getCatalogueImageFailureNextState({ imageIndex: 2, candidateCount: 3 }),
    { imageIndex: 2, useMemory: true, rememberedFailed: false },
  )
})

test('waits for saved-image fallback before reporting unavailable', () => {
  assert.deepEqual(
    getCatalogueImageFailureNextState({ imageIndex: 0, candidateCount: 1 }),
    { imageIndex: 0, useMemory: true, rememberedFailed: false },
  )
})

test('reports unavailable only after the saved reference image itself fails', () => {
  assert.deepEqual(
    getCatalogueImageFailureNextState({ imageIndex: 0, candidateCount: 1, usingRemembered: true }),
    { useMemory: true, rememberedFailed: true },
  )
})
