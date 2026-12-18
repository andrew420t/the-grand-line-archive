import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isDedicatedPreviewSupabaseProject,
  isSupabaseConfigAllowed,
  resolveSupabaseConfig,
} from '../src/lib/supabaseConfig.js'

test('the exact Grand Line Archive Testing project is accepted for previews', () => {
  const testingUrl = 'https://ehzqsnfkmwphyllhaqhe.supabase.co'
  assert.equal(isDedicatedPreviewSupabaseProject(testingUrl), true)
  assert.equal(isSupabaseConfigAllowed(testingUrl, true), true)
})

test('Production and lookalike Supabase URLs are rejected for previews', () => {
  assert.equal(isSupabaseConfigAllowed('https://aknokkfeufkfsggdfsyi.supabase.co', true), false)
  assert.equal(isSupabaseConfigAllowed('https://ehzqsnfkmwphyllhaqhe.supabase.co.attacker.example', true), false)
  assert.equal(isSupabaseConfigAllowed('https://ehzqsnfkmwphyllhaqhe.supabase.co/other-path', true), false)
})

test('normal Production builds retain their configured Supabase endpoint', () => {
  const productionUrl = 'https://aknokkfeufkfsggdfsyi.supabase.co'
  assert.equal(isSupabaseConfigAllowed(productionUrl, false), true)
  assert.deepEqual(
    resolveSupabaseConfig({
      VITE_SUPABASE_URL: productionUrl,
      VITE_SUPABASE_ANON_KEY: 'test-key',
      VITE_PREVIEW_SUPABASE_URL: 'https://ehzqsnfkmwphyllhaqhe.supabase.co',
      VITE_PREVIEW_SUPABASE_ANON_KEY: 'preview-test-key',
    }, false),
    { url: productionUrl, key: 'test-key' },
  )
})

test('preview builds resolve only preview-prefixed environment variables', () => {
  assert.deepEqual(
    resolveSupabaseConfig({
      VITE_SUPABASE_URL: 'https://aknokkfeufkfsggdfsyi.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'production-test-key',
      VITE_PREVIEW_SUPABASE_URL: 'https://ehzqsnfkmwphyllhaqhe.supabase.co',
      VITE_PREVIEW_SUPABASE_ANON_KEY: 'preview-test-key',
    }, true),
    { url: 'https://ehzqsnfkmwphyllhaqhe.supabase.co', key: 'preview-test-key' },
  )
})
