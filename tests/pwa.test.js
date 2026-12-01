import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')

test('PWA manifest defines a standalone Grand Line Archive app', async () => {
  const manifest = JSON.parse(await read('../public/manifest.webmanifest'))
  assert.equal(manifest.id, '/')
  assert.equal(manifest.start_url, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.background_color, '#11110f')
  assert.equal(manifest.theme_color, '#11110f')
  assert.ok(manifest.icons.some((icon) => icon.src === '/pwa-icon.svg' && icon.sizes === 'any'))
})

test('HTML includes the iPhone Home Screen and safe-area metadata', async () => {
  const html = await read('../index.html')
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/)
  assert.match(html, /rel="apple-touch-icon" href="\/pwa-icon\.svg"/)
  assert.match(html, /apple-mobile-web-app-capable" content="yes"/)
  assert.match(html, /apple-mobile-web-app-status-bar-style" content="black-translucent"/)
  assert.match(html, /viewport-fit=cover/)
})

test('service worker only caches same-origin versioned build assets', async () => {
  const worker = await read('../public/sw.js')
  assert.match(worker, /url\.origin !== self\.location\.origin/)
  assert.match(worker, /STATIC_ASSET_PATTERN/)
  assert.match(worker, /request\.mode === 'navigate'/)
  assert.match(worker, /request\.method !== 'GET'/)
  assert.match(worker, /cache\.put\(request, response\.clone\(\)\)/)
  assert.match(worker, /await fetch\(request\)/)
  assert.doesNotMatch(worker, /supabase\.co|\/rest\/v1|\/auth\/v1/)
})
