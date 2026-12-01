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
  assert.ok(manifest.icons.some((icon) => icon.src.startsWith('/apple-touch-icon.png') && icon.type === 'image/png'))
  assert.ok(manifest.icons.some((icon) => icon.src === '/pwa-icon.svg' && icon.sizes === 'any'))
})

test('HTML includes the native PNG iPhone Home Screen icon and safe-area metadata', async () => {
  const html = await read('../index.html')
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/)
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png\?v=2"/)
  assert.match(html, /apple-mobile-web-app-capable" content="yes"/)
  assert.match(html, /apple-mobile-web-app-status-bar-style" content="black-translucent"/)
  assert.match(html, /viewport-fit=cover/)
})

test('application shell respects iOS safe areas without breaking sticky navigation', async () => {
  const css = await read('../src/App.css')
  const shellStyles = css.match(/\.site-shell\s*\{([^}]*)\}/s)?.[1] || ''

  assert.match(shellStyles, /overflow-x:\s*clip/)
  assert.match(shellStyles, /padding-block:\s*env\(safe-area-inset-top\)\s+env\(safe-area-inset-bottom\)/)
  assert.match(shellStyles, /padding-inline:\s*env\(safe-area-inset-left\)\s+env\(safe-area-inset-right\)/)
  assert.match(css, /min-height:\s*100dvh/)
  assert.match(css, /mobile-menu-button\s*\{[^}]*min-width:\s*44px/s)
  assert.match(css, /header-actions \.account-button\s*\{[^}]*min-width:\s*44px/s)
  assert.match(css, /html \.site-shell input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\),\s*html \.site-shell select,\s*html \.site-shell textarea\s*\{\s*font-size:\s*16px/s)
  assert.match(css, /\.order-confirmation-backdrop\s*\{[^}]*safe-area-inset-top/s)
  assert.match(css, /\.order-confirmation\s*\{[^}]*100dvh/s)
  assert.match(css, /\.site-shell \.product-edit-backdrop\s*\{[^}]*safe-area-inset-top/s)
  assert.match(css, /\.site-shell \.product-edit-backdrop \.product-edit-modal\s*\{[^}]*100dvh/s)
  assert.match(css, /\.site-shell \.scanner-match-confirmation__backdrop\s*\{[^}]*safe-area-inset-top/s)
  assert.match(css, /\.site-shell \.scanner-match-confirmation\s*\{[^}]*100dvh/s)
})

test('Apple touch icon is a valid 180px PNG rather than an SVG fallback', async () => {
  const icon = await readFile(new URL('../public/apple-touch-icon.png', import.meta.url))
  assert.equal(icon.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(icon.readUInt32BE(16), 180)
  assert.equal(icon.readUInt32BE(20), 180)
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
