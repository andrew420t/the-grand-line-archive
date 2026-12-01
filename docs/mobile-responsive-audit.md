# Mobile responsive audit

## Scope and environment

The audit covered the shared application shell, storefront, product detail, account entry, administrator entry, and the responsive rules used by the account and admin screens. Browser checks used the local Vite app without Supabase configuration; they did not connect to a database.

The PWA setup was already present: `viewport-fit=cover`, standalone display, the dark theme/status-bar metadata, and the iPhone touch icon. These settings were retained.

## Findings and fixes

| Finding | Result |
| --- | --- |
| The app shell had no top, bottom, or landscape safe-area padding despite using an edge-to-edge viewport. The iOS status area/home indicator could overlap content in standalone mode. | Added `env(safe-area-inset-*)` padding and dynamic viewport sizing to the shell. |
| Fixed basket, sign-in, order-confirmation, product-edit, and scanner-confirmation surfaces did not consistently account for safe insets or the changing iOS viewport/keyboard. The product editor also overrode the shared modal's safe padding. | Added safe-area-aware padding and `dvh`-bounded scroll regions while preserving existing desktop sizing. |
| The shell's `overflow: hidden` could prevent the sticky admin navigation from sticking during page scroll. | Changed horizontal clipping to `overflow-x: clip`, which keeps horizontal overflow contained without making the shell a scroll container. |
| At phone widths, the menu/account/Captain's Quarters controls were only 35px, and admin tabs/camera actions were below a comfortable touch size. | Raised primary mobile and iPad header controls, admin tabs, camera actions, product/filter actions, and modal close controls to at least 44px. |
| At 768px, the three-column header could let the action group overlap the centered navigation. | Rebalanced tablet header columns and compacted the administrator-access action. Browser checks now show no overlap at 768px or 1024px. |
| Small mobile form-control text (10–12px) can trigger iOS Safari's automatic zoom when focused. | Set mobile text inputs, selects, and textareas to 16px. |
| The Windows production build resolved `./OrderConfirmation` to the similarly named `orderConfirmation.js` module and failed to find a default export. | Made the component import explicit as `./OrderConfirmation.jsx`. |

No separate image/avatar rendering defect was confirmed in source review. Wanted-poster avatar selection and the authenticated admin/catalogue flows could not be exercised without account data.

## Changed files

- `src/App.css` — safe areas, dynamic modal sizing, tablet header layout, mobile touch sizing, and mobile input sizing.
- `src/index.css` — dynamic viewport minimum sizing.
- `src/App.jsx` — explicit component extension for Windows module resolution.
- `tests/pwa.test.js` — regression assertions for safe-area, viewport, modal, and touch-target rules.
- `docs/mobile-responsive-audit.md` — findings, verification, and device-test limitations.

## Verification

- `npm test` — **passed: 325 tests, 0 failures**.
- `npm run lint` — **passed** with 20 existing warnings in unrelated React hooks/effect/ref and unused-code checks.
- `npm run build` — **passed**. Vite still reports the existing main JavaScript chunk at about 1.08 MB, above its 500 kB advisory threshold.
- Local browser emulation covered 375×667, 375×812, 390×844, 430×932, 768×1024, 1024×768, and 1440×900. The `/`, `/shop`, `/product/none`, `/account`, and `/admin/access` routes showed no horizontal document overflow; the shared header had no nav/action overlap. Menu, sign-in modal, and empty basket interactions were checked.
- At phone widths, header action targets measured at least 44px high and search/select controls computed to 16px.
- `npm ci` reported one high-severity dependency advisory; dependencies were not changed or audited as part of this layout task.

## Remaining device checks

The browser used for emulation is not iPhone Safari. Its safe-area environment values do not reproduce the iPhone notch, home indicator, or keyboard. Before release, verify Safari browser mode and an installed Home Screen app on physical iPhone hardware, including portrait/landscape, keyboard-open modals, wanted-poster avatars, and camera permission/capture. Verify iPad touch and admin-only screens with an authorized test account as well. The local browser session had no Supabase configuration, so authenticated catalogue, image-library, scanner, checkout, and saved-collection data flows were not exercised.

No Production Supabase access, database writes/migrations, deployment, or PR merge was performed.
