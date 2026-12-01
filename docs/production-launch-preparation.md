# Production launch preparation — 1 December 2026

## Scope and safety

This is a preparation document only. It does not authorise or perform any Production database writes, migrations, Auth changes, Storage changes, Cloudflare setting changes, or deployments.

- Repository: `andrew420t/the-grand-line-archive`
- Source branch: `master`
- Source commit audited: `f40031455fcead3793a87c95013b8fb4dd3ea9df`
- Confirmed Production Supabase project: `aknokkfeufkfsggdfsyi`
- Testing Supabase project: `ehzqsnfkmwphyllhaqhe`
- Production must never use Testing credentials; Preview must never use Production credentials.
- PR #37 and PR #38 remain untouched.

## Read-only Production findings

Production project is `ACTIVE_HEALTHY`, region `eu-west-1`, PostgreSQL 17.12.

The existing Production data/schema is not empty. Current table metadata reports:
- `products`: 32 rows
- `sets`: 23 rows
- `categories`: 5 rows
- `profiles`: 2 rows
- `product_images`: 12 rows
- `site_settings`: 1 row
- Storage bucket `product-card-images`: public, 10 MiB limit, JPEG only
- `storage.objects`: 29 rows

Existing Production tables include `cards`, `products`, `orders`, `order_items`, `messages`, `profiles`, `product_images`, `site_settings`, `support_conversations`, `support_messages`, `account_recovery_requests`, and `order_archives`.

Existing Production order schema is older:
- `orders`: `id,user_id,total,status,shipping_address,created_at`
- `order_items`: `id,order_id,card_id,quantity,price_at_purchase`

Existing Production functions include:
- `is_admin()`
- `get_or_create_support_conversation(uuid,uuid,text)`
- `send_support_message(uuid,text)`
- `mark_support_conversation_read(uuid)`
- `submit_account_email_recovery(text,text,text)`
- `handle_new_user()`

Production does not currently expose the newer `create_order_atomic(jsonb)`, `update_order_status_atomic(uuid,text)`, or `send_order_message(uuid,text)` functions.

Production has 3 recorded migrations; Testing has 16. There are migration-version differences and some similarly named migrations have different versions. **Do not replay Testing migration history wholesale or mark Testing versions as applied in Production.** Compare actual schema and migration content individually.

## Proposed targeted database work

The reviewed source migration is copied without execution to:
`supabase/production-review/20261201_order_flow_compatibility.sql`

It is based on the existing reviewed additive migration:
`supabase/review-only/order-confirmation-messaging-email.sql`

It proposes to:
1. Add compatibility columns to `orders` while retaining legacy columns.
2. Backfill `total_amount` from legacy `total` where appropriate.
3. Add `product_id` and `unit_price` to `order_items`, retaining legacy `card_id` and `price_at_purchase`.
4. Add the product foreign key and useful indexes.
5. Create `order_messages` with RLS and restricted access.
6. Add sender-authorized `send_order_message` RPC.
7. Add atomic checkout and order-status RPCs with server-side price/stock checks.
8. Restrict direct client writes to orders and order items.

### Required preflight before approval

The proposed SQL must not be applied until all of the following are reviewed against Production:
- Full column definitions, defaults, constraints, triggers and RLS policies for `orders` and `order_items`.
- Existing policies/grants on `products`, `profiles`, `orders` and `order_items`.
- Existing `is_admin()` implementation and EXECUTE grants.
- Any existing order rows and line items; validate backfill behavior without changing them.
- Verify no existing `order_messages` table or function with conflicting definition.
- Verify the `products` columns used by checkout (`id,name,price,stock_quantity,status,updated_at`) and profile `display_name`.
- Confirm transaction/rollback behavior and review all grants/revokes.
- The owner has explicitly approved proceeding despite no available Production backup. Record this as a material operational risk; keep the proposed migration additive, avoid destructive operations, and do not claim a tested restore path.

No order, product, customer, profile, image, or storage data should be deleted or replaced.

## Application integration verified against master

The current application calls `create_order_atomic({ p_items })` for checkout, `update_order_status_atomic({ p_order_id, p_new_status })` for admin status changes, reads `orders` and `order_items` through the Data API, and reads/sends order conversations through `order_messages` and `send_order_message`. The admin email function is invoked after a successful checkout using `supabase.functions.invoke('notify-new-order', { body: { orderId } })`; notification failure is intentionally separate from order creation.

The proposed order migration's broad revocation of direct `orders`/`order_items` writes is consistent with the inspected current `src/App.jsx` checkout/status call paths, which use RPCs, and the inspected order-history path is read-only. This must be rechecked if application code changes before merge. Order archive writes use the separate `order_archives` table and are not revoked by this migration.

The order conversation component currently contains an undefined `isAdmin` reference in its composer placeholder. This is an application runtime defect and must be fixed before the order messaging UI is considered launch-ready.

## Other database and service gaps

The current application contains `supabase/functions/notify-new-order/index.ts`. The Production Supabase Edge Functions listing returned no deployed functions. The notification function therefore needs a separate deployment/configuration review.

The function requires the following Edge Function secrets:
- `RESEND_API_KEY`
- `ORDER_EMAIL_FROM`

Do not put these values in GitHub, source code, client-side Vite variables, or chat. The email sender/domain must be verified with the email provider before live sending is enabled. Confirm the application invokes the function and that the function's database query fields match the final order schema.

Existing account/support tables and their RPCs are already present in Production; do not recreate them blindly. The existing Production `product-card-images` bucket is already configured. Do not create a duplicate bucket or change its visibility/limits without a separate review.

## Cloudflare / application deployment

Current repository configuration:
- `wrangler.jsonc` defines Worker `the-grand-line-archive`, with static assets in `./dist` and the card-image proxy worker.
- `.github/workflows/cloudflare-preview.yml` deploys only isolated PR preview Workers and only when dedicated preview credentials exist.
- No confirmed Production deploy workflow was found in the repository.
- `vite.config.js` selects `VITE_PREVIEW_*` for preview builds and `VITE_*` for non-preview builds.
- `src/lib/buildEnvironment.js` uses branch metadata and fails closed for CI builds with unknown branch metadata.

Before launch, inspect Cloudflare account settings directly:
1. Confirm the production Worker and custom domain/route.
2. Confirm the Production Git branch is `master`.
3. Confirm Production build command is `npm ci && npm run build` (or Cloudflare's equivalent configured build/install fields).
4. Confirm Production-only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` point to `aknokkfeufkfsggdfsyi`.
5. Confirm preview build variables use only `VITE_PREVIEW_SUPABASE_URL` and `VITE_PREVIEW_SUPABASE_ANON_KEY` pointing to `ehzqsnfkmwphyllhaqhe`.
6. Never reuse preview credentials as Production credentials or vice versa.
7. Review Worker bindings, compatibility date, SPA fallback and `/_card-image/*` routing.
8. Keep a known-good deployment available for rollback.

The current assistant connection cannot read Cloudflare account settings or verify the live domain/zone. The owner will need to provide dashboard access through an approved connection or perform any required login/verification prompts.

## Production launch acceptance checklist

- [x] Owner explicitly acknowledged that no Production backup is available and approved continuing without one; no restore path is claimed.
- [ ] Production migration preflight reviewed.
- [ ] Migration SQL reviewed and explicitly approved.
- [ ] Production migration applied only after approval.
- [ ] Post-migration schema, functions, grants and RLS rechecked.
- [ ] Production Edge Function deployed and secrets configured securely.
- [ ] Email sender/domain verified; test email confirmed.
- [ ] Cloudflare Production Worker/domain/build settings verified.
- [ ] Production build succeeds with Production Supabase variables only.
- [ ] Smoke tests: public catalogue, card images, login, registration, profile/avatar, admin login, inventory, cart, checkout, stock reservation, order history, order messages, support inbox, local pickup and order email.
- [ ] No shipping checkout is enabled; pickup remains local pickup only.
- [ ] Rollback plan and post-launch monitoring confirmed.

## Database migration rehearsal (1 December 2026)

### Earlier pre-correction runtime rehearsal

An earlier version of the migration was rehearsed against a temporary legacy-schema clone inside a Testing transaction. Runtime assertions passed for atomic checkout, stock reservation, customer/admin order messaging, allowed status progression, cancellation stock restoration, and insufficient-stock rejection. That rehearsal predates the final correction to remove unsupported `public.messages` policy alterations, so its runtime assertions are useful historical evidence but are not treated as final post-correction sign-off.

### Post-correction legacy-shape DDL rehearsal

The corrected migration at PR head `6d0c6b76c81b0d55b8819bb5f82fda7fa66bd225` was executed against a temporary `pr71_rehearsal_20261201` schema inside the Testing Supabase project's transaction. The clone used the inspected Production-era `orders` columns (`id,user_id,total,status,shipping_address,created_at`), `order_items` columns (`id,order_id,card_id,quantity,price_at_purchase`), the dependent product/profile fields required by the migration, and the Production policy names that the migration alters. The migration's `public` schema references were redirected to this temporary schema only.

The corrected migration completed without SQL errors. The transaction was explicitly rolled back. A follow-up query confirmed the temporary schema was absent and Testing's existing data remained unchanged (1 order, 1 order item, 0 order messages).

A separate post-correction rollback-only execution against Testing's existing current schema also completed without SQL errors. Its follow-up query again confirmed 1 order, 1 order item, and 0 order messages.

### Post-correction runtime assertions

The corrected migration was then applied to a fresh temporary clone schema, still inside a single Testing transaction, and the following runtime assertions all passed:

- Checkout created an order and item row with both legacy and new amount/price fields populated.
- Stock reservation reduced the temporary product quantity by the requested amount.
- A customer message was stored with the customer sender role; after switching the test profile role to admin, an administrator reply was stored with the admin sender role.
- The allowed order status path pending → processing → shipped → completed succeeded.
- An invalid completed → cancelled transition was rejected.
- Cancelling a second reserved order restored stock exactly once; repeating cancellation did not restore it again.
- An insufficient-stock checkout was rejected and did not change stock.

The full test transaction was rolled back. A follow-up query confirmed the temporary schema was absent and Testing remained at 1 order, 1 order item and 0 order messages. A separate read-only Production check still showed 0 orders, 0 order items, no `create_order_atomic(jsonb)` function and no `order_messages` table. No Production changes were made.

### Remaining validation

These rehearsals provide strong SQL/schema and core RPC-behaviour evidence against a clone of the inspected legacy Production column and policy names. They are not a byte-for-byte clone of every Production constraint, trigger, grant, extension, or dependency. They do not test browser checkout, live email delivery, the deployed Edge Function, or Cloudflare Production settings. Those operational checks remain outstanding and require their separate approval/access gates. Production remains unmodified.

## Latest verification (1 December 2026)

- Current PR head: `6d0c6b76c81b0d55b8819bb5f82fda7fa66bd225`.
- GitHub Actions `Verify application` run #1344 completed successfully. Dependency installation, automated tests, lint, and the production Vite build all completed successfully.
- GitHub Actions `Cloudflare Isolated Preview` run #38 completed successfully for the isolated demo preview build. The dedicated preview Worker configuration and deployment steps were skipped because preview deployment credentials were unavailable; this is not evidence of a live Preview Worker deployment.
- The GitHub `Workers Builds: the-grand-line-archive` check also completed successfully on this PR head.
- A post-correction rollback-only SQL run was executed against the Testing project's existing schema. The migration completed without SQL errors and the transaction was explicitly rolled back. A follow-up read confirmed Testing still had 1 order, 1 order item, and 0 order messages. This validates execution against the current Testing schema only; it does not replace the exact legacy-Production-schema clone rehearsal.
- Production Supabase remains unchanged. No Production migration, Edge Function deployment, or Cloudflare Production deployment has been performed.

## Independent Production migration review (1 December 2026)

A read-only review of the live Production catalog found that the proposed migration attempted to alter two policies on the legacy `public.messages` table (`Users can send messages` and `Users can view their own messages`) that do not exist in Production. Those statements would have caused the migration to stop with an error before completion.

The migration has therefore been corrected in the PR branch to leave the separate legacy `messages` subsystem unchanged. The live Production `orders` and `order_items` tables have nullable legacy `card_id` and the expected legacy columns; the inspected `products` table contains the fields required by the checkout RPC, and `profiles.display_name` exists. Production's existing `is_admin()` and `handle_new_user()` definitions were also inspected read-only.

This correction is limited to removing unsupported policy alterations; it does not apply the migration or change Production. The fresh CI run and rollback-only current-Testing-schema execution are now complete (see Latest verification). The earlier legacy-schema clone rehearsal predates this correction and is not being represented as a post-correction rehearsal. Before the migration can be considered ready for approval, repeat the end-to-end legacy-schema clone rehearsal using the corrected SQL and verify all runtime assertions.

## Explicit approval gates

The owner has explicitly authorised continuing with the launch preparation despite the absence of a Production backup. This does not authorise Production deployment. Any database migration must still be proven compatible and reviewed against the live schema, and the exact migration effects must be reported before execution. Auth, Storage, Edge Function secrets, Cloudflare configuration and Production deployment remain separate operational steps; dashboard-only actions must be identified honestly.
