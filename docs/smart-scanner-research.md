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
