import { handleCardImageProxy } from '../../src/cardImageProxy.js'

// Cloudflare Pages serves the public archive on *.pages.dev. Pages does not
// execute the standalone Workers entrypoint in src/worker.js unless deployed
// as a Workers Static Assets project. This Pages Function makes the same
// validated, same-origin image proxy available on the actual Pages deployment.
export async function onRequest({ request }) {
  return handleCardImageProxy(request)
}
