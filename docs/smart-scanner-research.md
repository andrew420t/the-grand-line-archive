# Smart Scanner: research and implementation notes

Last updated: 2026-12-18

## Goal

Add a Collectr-style, card-by-card scanning experience without replacing the current scanner. The target flow is:

1. Open a live rear-camera view with a card-shaped guide.
2. Place one card in the guide and capture it manually, or optionally enable steady-frame auto capture.
3. Send that captured image through the existing OCR and catalogue pipeline.
4. Show a compact candidate result and open a comparison sheet.
5. Compare **Your Picture** with a catalogue match and swipe across alternative printings.
6. Confirm the exact printing deliberately. Never silently accept a visual or OCR guess.
7. Once a price mapping is verified, show a sourced market-price estimate and add it to a scan-session running total.

The attached 2026-12-18 recording shows the important UX pattern: the shutter is used, a compact result tile and total appear, and the detail sheet lets the user choose among multiple printings of the same card. It does not prove that recognition runs continuously on every video frame.

## Current implementation on the feature branch

### Live capture path

- New component: `src/admin/LiveCardCamera.jsx`.
- Opens a separate `getUserMedia` camera path with a card-sized guide.
- Captures the pixels inside the guide, not the entire camera frame.
- Can request continuous focus where the browser/device exposes it.
- Provides a manual shutter and optional steady-frame auto capture.
- Uses the existing tested viewfinder-geometry helper from `photoCapture.js`, extended with an explicit `objectFit: 'cover'` option for the live preview.
- A captured image is inserted into the existing Scan Card photo state and triggers the current scanner automatically.
- The old `PhotoStudio` remains present for native iPhone still-photo capture, file upload, manual cropping, and number-only scanning.

The steady-frame signal currently measures motion and image detail inside the guide. It is **not** a trained card detector and cannot prove a card is present. Auto capture is opt-in; the shutter remains available.

### Recognition and candidate selection

- The existing Tesseract.js scanner, OP/EB number parsing, multilingual catalogue lookup and confirmation flow are preserved.
- New module: `src/admin/cardVisualSimilarity.js`.
- Current visual comparison is a small local image descriptor (luminance structure plus colour histograms), not a trained neural network, CLIP model or learned card classifier.
- It returns a heuristic 0–100 similarity score, not a probability or calibrated confidence.
- It compares a bounded number of exact catalogue image candidates, retries the catalogue resolver's ordered image URLs, and gracefully skips images that the browser cannot read because of CORS/proxy failures.
- The score is used only as a printing-level tie-breaker for candidates sharing the same printed card number. Stronger OCR number evidence is compared first.
- Visual similarity never confirms a match. The user still chooses the result and taps the existing confirmation action.
- The confirmation's alternative-printing list is now a horizontal, swipeable strip.

### Not yet implemented

- A trained image-embedding model running in the browser.
- Reliable automatic card-boundary/quadrilateral detection and perspective correction for arbitrary uploaded photographs.
- A compact multi-card scan session, with a running value total.
- A production price provider/mapping.
- Physical-device acceptance on iPhone/iPad and a real-card photo matrix.

These are explicit next stages, not capabilities that should be described as complete.

## Preferred live-recognition provider candidate: TCGGraph

Research checked 2026-12-18. This is the strongest fit found so far for the live, Collectr-style scanner and should be treated as a provider candidate, not an approved purchase or active integration.

### Why it matches the target workflow

TCGGraph publishes a One Piece-specific recognition product:
- It reports 8,124 matchable One Piece printings across six languages: English, French, Japanese, Traditional Chinese, Simplified Chinese and Korean.
- It documents a persistent WebSocket at `wss://api.tcggraph.com/v1/scan` for live camera frames, plus a single-photo HTTPS endpoint. The same match response shape is used for both.
- It returns a detected card box and (when available) four corners, so the camera can show the detected outline.
- It returns confidence, card identity, set, collector number, language and candidate alternatives.
- It returns explicit `printingResolved` and `finishResolved` flags. This is important: the finish is not guessed when multiple finishes exist, and shared-artwork candidates are exposed for manual confirmation.
- The response includes Cardmarket EUR and TCGplayer USD prices where available, with pricing on the match rather than a second request.
- An unresolved frame has a reason/candidates count and is not billed. The published live socket figures are a 500 ms median and 2.0 s p95 server-side on matched frames (provider-reported).

This directly addresses the Saint Shamrock/Kaido issue from the recording: the service can return alternatives when the first match is not settled, and the UI must let the user choose the correct local catalogue printing instead of silently accepting the top candidate.

### Published scan costs

- Pay-as-you-go: `$0.012 per matched card`, no monthly plan or minimum. Unmatched frames are not billed.
- Recognition Starter: `$29/month` for 6,000 matched cards; published overage `$0.008 per scan`.
- Recognition Growth: `$89/month` for 25,000 matched cards.
- Recognition Scale: `$249/month` for 100,000 matched cards.
- Scan recognition is metered separately from data API credits. The recognition response itself already includes prices. A separate data plan appears unnecessary for this scanner-only response path, but confirm this with the provider before signing up.
- The general API terms allow returned data to be displayed inside a paid product, but raw-dataset redistribution requires a separate licence.

For a small first trial, pay-as-you-go is cheaper and avoids a recurring commitment. At 100 matched scans it would be $1.20 before tax; 1,000 matches would be $12. This calculation is based only on the published per-match rate, not an account quote.

### Security and privacy gates

- The provider's documented safe flow is to keep the API key server-side, request a short-lived single-use socket ticket, then connect the browser to the WebSocket using that ticket. Never embed the permanent API key in React or Vite client bundles.
- The feature therefore needs an authenticated same-origin server route to mint tickets, protected by the Archive's actual admin authorization. The route must reject unauthenticated/non-admin users, apply rate limits, and never proxy a permanent API key back to the browser.
- The provider privacy policy describes 30-day API request logs, but the public policy reviewed here does **not explicitly say whether uploaded card photographs or live camera frames are stored, retained, or used to train recognition models**. Before any user photo is transmitted, obtain a written answer from the provider and confirm the owner is comfortable with that processing.
- No account, plan, API key, billing method, image upload or live request has been created or sent.

### Integration rules if approved

1. Keep local Tesseract OCR and catalogue matching as a fallback and independent cross-check.
2. Require the provider result's card number, set and language to agree with our own catalogue before using it to fill inventory fields.
3. If `printingResolved` is false, show the provider's alternatives plus our own catalogue candidates; require the user to select one.
4. If `finishResolved` is false, display a finish choice and do not attach one price to an unresolved finish.
5. Do not let a provider price replace local inventory asking prices. Show market source, source currency and updated timestamp separately.
6. Keep Cardmarket EUR and TCGplayer USD as separate source values. Any GBP equivalent must disclose the FX source/date and remain an estimate.
7. Count a card in the session total only after the user confirms the exact local catalogue printing and the selected price source is present.
8. Do not feed unmatched or unconfirmed scans into provider feedback/training.

Sources:
- One Piece recognition and language coverage: https://tcggraph.com/recognition/one-piece
- Live socket, match response, prices and alternatives: https://tcggraph.com/recognition
- Pricing: https://tcggraph.com/pricing
- Terms of service: https://tcggraph.com/legal/terms
- Privacy policy: https://tcggraph.com/legal/privacy

### Alternative: CardOS Vision API

CardOS documents a single-photo Vision endpoint for One Piece, with candidate alternatives, per-printing card records and a free feedback/confirmation endpoint. Its Card Data API includes 500 free credits/month; a vision identification costs 5 credits, and the published price after that is $2 per 1,000 credits (about $0.01 per identification). A scan with multiple printings is still a manual confirmation, and the confirmation endpoint trains the provider's matcher using the photo and the card the user selected. I did not find a live camera WebSocket in the reviewed CardOS docs, so it is a possible still-photo fallback, but TCGGraph currently fits both requested camera modes more closely.

Sources:
- Vision upload and cost: https://business.getcardos.com/docs/onepiece/card-printings
- CardOS pricing: https://business.getcardos.com/pricing
- CardOS confirmation/learning loop: https://business.getcardos.com/docs/vision/confirm

## Price research

### Cardmarket public files — strongest no-key European research option

Cardmarket's official July 2025 update states that its product catalog export and price data export are public, updated daily, and may be imported and incorporated into other applications without extra permission or an API access point. Cardmarket's 2024 announcement also says the price guide and product catalog are downloadable on demand and are intended to support websites/apps. This is distinct from the authenticated Cardmarket API, for which new access is restricted.

- One Piece game ID: `18`.
- Product list file: `https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_18.json`.
- Daily price guide file: `https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_18.json`.
- Price guide metadata includes `createdAt`; rows are keyed by `idProduct` and contain fields such as `trend`, `avg`, `low`, `avg1`, `avg7` and `avg30`.
- Product list rows include `idProduct`, `idExpansion` and `name`; the price row is joined by `idProduct`.
- This yields EUR figures and is a natural fit for a European-facing archive; any GBP equivalent must show the FX source and conversion date.

**Important identity limitation:** Cardmarket's public One Piece product list does not supply a reliable structured variant/language key that our catalogue can currently join to every printing. An open-source implementation demonstrates that multiple Cardmarket products can share one OP/EB/P card number (base, parallel, manga art, reprints, promos), and resorts to ordering product versions by price to guess which is base/parallel/manga. Its own notes flag such guesses as uncertain. We must not silently copy that heuristic into the Archive. Until we have a verified product-to-printing map, Cardmarket can only be shown as an explicitly ambiguous group of possible listings for a detected number, not as a confirmed price for an individual parallel or language.

Sources:
- Cardmarket official July 2025 public-file announcement: https://insight.cardmarket.com/en/Articles/whats-new-on-cardmarket-7-2025
- Cardmarket official 2024 explanation of API alternatives: https://insight.cardmarket.com/en/Articles/the-state-of-cardmarket-2024
- Cardmarket One Piece product and price file locations are documented in a public implementation: https://github.com/SpikeTheDragon40k/tcg-cardchecker
- Cardmarket general API availability/help: https://help.cardmarket.com/en/cardmarket-api

### TickerMint — richer printing-level data, paid commercial use

TickerMint's One Piece developer page (updated 2026-12-17) reports a One Piece catalogue with daily TCGplayer market-price data and examples of product records that include set, card number, printing label, product ID and market price in USD. This looks much closer to the exact variant-level mapping the scanner wants.

However, TickerMint explicitly states:
- No-key access is limited to 25 lookups/day/IP, 30 days of history, and personal/non-commercial projects with a link back.
- Using prices in a commercial app/site/tool requires its **API Commercial plan at $49/month**.
- It prohibits mirroring/reselling the data.

The Archive is a public storefront and commercial use is the relevant classification to confirm. Do not build production calls against the free quota, sign up for a trial, enter a payment card, purchase a plan, or expose any key without the owner's explicit approval. This is a possible future option, not an integration already enabled.

Source: https://tickermint.cards/developers/one-piece

### TCGCSV / TCGplayer market data

TCGCSV publicly mirrors category, group, product and price data originating from TCGplayer. Its documented model is:
- A category represents a game.
- A group represents a set.
- Group products contain a `productId` and may include `extendedData` such as rarity and card number.
- Price rows are separate and are joined to products using `productId`.
- TCGCSV says it updates daily.
- It does not publish SKU-level data, so it does not provide condition-specific prices or a full condition/language/printing tuple.

The current category feed lists **One Piece Card Game as category 68**. Publicly referenced group examples include OP-18 group 24833 and OP-17 group 24736. These examples must not be used as a complete hard-coded set map; the implementation should discover groups and reconcile their names/codes.

TCGplayer's official developer guide currently says it is no longer granting new API access. TCGCSV remains a useful research source but is less attractive than Cardmarket's Europe-centred public files or TickerMint's more explicit variant-level records.

Sources:
- TCGCSV home and data model: https://tcgcsv.com/
- TCGCSV FAQ and product/price join example: https://tcgcsv.com/faq
- TCGCSV documentation / daily sync guidance: https://tcgcsv.com/docs
- Current category feed: https://tcgcsv.com/tcgplayer/categories
- One Piece category 68 groups: https://tcgcsv.com/tcgplayer/68/groups
- TCGplayer API access note: https://docs.tcgplayer.com/docs/getting-started

### Price integration rules

1. Do not show a price merely because the card number matches.
2. Match a price row to a product only after the product's set, card number, language/market and printing identity have been checked.
3. Keep normal, parallel, alternate-art, SP, promo and DON!! entries distinct.
4. Do not substitute an English price for a Japanese or Chinese printing.
5. If the provider cannot distinguish a finish or language, mark the price as ambiguous/unavailable instead of borrowing a nearby product's price.
6. Show provider name, source currency, update time/date and the type of figure (for example, Cardmarket trend or TCGplayer market-price estimate).
7. Do not present a market trend as a guaranteed sale price or a condition-specific quote.
8. If converting EUR/USD into GBP, preserve the source-currency value and display the conversion as an estimate with the FX source and conversion date.
9. The scan-session total should sum only user-confirmed printings with a verified price mapping. Show how many scanned cards are priced; never silently treat unpriced cards as £0.

## Next implementation stages

### Stage A — Stabilise and verify this slice
- Run the repository's full tests, lint and build on the exact feature branch.
- Fix any issues found.
- Review camera lifecycle, iOS browser permissions, guide geometry, crop bounds, candidate-image fallbacks and OCR ranking regressions.

### Stage B — Better visual recognition
- Benchmark the current descriptor against a labelled set of real One Piece card photographs, including Saint Shamrock, Kaido and cards with normal/parallel/alternate-art variants.
- Evaluate a browser-side learned image-embedding model (for example, an ONNX/Transformers.js image-feature-extraction model) only after measuring model size, download cost, iPhone/iPad memory use and accuracy.
- Keep OCR and card-number identity as the primary gate until the visual model demonstrates reliable printing-level accuracy.

### Stage C — Card boundaries
- Evaluate a real card quadrilateral detector and perspective correction for still photos and live camera frames.
- Keep the current gold guide as a deterministic crop fallback.
- Never submit an unverified auto-crop as the only source of truth; provide the original picture and allow manual correction.

### Stage D — Price catalogue and scan session
- Audit TCGCSV One Piece groups/products/prices and prove the product-to-printing link for a representative matrix before displaying any market value.
- Prefer daily server-side cache/snapshot ingestion over repeatedly polling TCGCSV from each device, following its documented daily-sync guidance.
- Add a small result tile, swipeable detail sheet, source/date/currency labels, and a scan-session total that accounts for unpriced cards.
- Keep language/finish ambiguity visible.

## Safety and release boundaries

- This work is isolated to `feature/smart-live-card-scanner-2026-12-18`.
- Do not merge into `master` without explicit approval.
- Do not alter Production Supabase, Production secrets, Cloudflare Production settings or Production deployment.
- Do not run migrations, upload card images, write recognition examples or modify existing inventory as part of scanner research.
- Keep all current photo workflows and the old scanner available.
- Do not delete branches, commits, products or images.
- A successful CI build is not evidence of physical iPhone/iPad acceptance. Real-device acceptance remains a release gate.
