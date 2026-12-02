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
- [x] Full column definitions, defaults, constraints, triggers and RLS policies for `orders` and `order_items`.
- [x] Existing policies/grants on `products`, `profiles`, `orders` and `order_items`.
- [x] Existing `is_admin()` implementation and EXECUTE grants.
- [x] Existing order rows and line items reviewed read-only; Production currently has 0 orders and 0 order items.
- [x] Verified no existing `order_messages` table or conflicting order-message RPC.
- [x] Verified the `products` columns used by checkout (`id,name,price,stock_quantity,status,updated_at`) and profile `display_name`.
- [x] Confirmed rollback-only rehearsal and reviewed proposed grants/revokes.
- The owner has explicitly approved proceeding despite no available Production backup. Record this as a material operational risk; keep the proposed migration additive, avoid destructive operations, and do not claim a tested restore path.

No order, product, customer, profile, image, or storage data should be deleted or replaced.

## Application integration verified against master

The current application calls `create_order_atomic({ p_items })` for checkout, `update_order_status_atomic({ p_order_id, p_new_status })` for admin status changes, reads `orders` and `order_items` through the Data API, and reads/sends order conversations through `order_messages` and `send_order_message`. The admin email function is invoked after a successful checkout using `supabase.functions.invoke('notify-new-order', { body: { orderId } })`; notification failure is intentionally separate from order creation.

The proposed order migration's broad revocation of direct `orders`/`order_items` writes is consistent with the inspected current `src/App.jsx` checkout/status call paths, which use RPCs, and the inspected order-history path is read-only. This must be rechecked if application code changes before merge. Order archive writes use the separate `order_archives` table and are not revoked by this migration.

The undefined `isAdmin` reference in the order conversation composer was fixed in this PR branch. The corrected component now uses a neutral pickup-message placeholder and does not reference an undefined variable.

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

The final ACL-adjusted migration was then applied to a fresh temporary clone schema inside one Testing transaction. The clone reproduced the inspected legacy Production constraints and relevant policy names, including:
- `orders.total NOT NULL` and its `auth.users` user foreign key.
- `order_items.quantity NOT NULL`, `price_at_purchase NOT NULL`, nullable legacy `card_id`, and its foreign keys.
- Product non-negative price/stock checks and allowed status check.
- Profile role check (`customer` or `admin`) and auth-user foreign key.
- Existing order, order-item and profile policy names, including admin policies.
- The existing `auth.users.on_auth_user_created` trigger referencing `public.handle_new_user()`.

The final runtime assertions all passed:
- Checkout created order and item rows with both legacy and new amount/price fields populated.
- Stock reservation reduced the temporary product quantity correctly.
- Customer messages and administrator replies were stored with the correct sender roles.
- The allowed status path pending → processing → shipped → completed succeeded.
- An invalid completed → cancelled transition was rejected.
- Cancellation restored reserved stock exactly once, including on a repeated cancellation request.
- Insufficient-stock checkout was rejected without changing stock.

The migration now preserves the existing `handle_new_user()` trigger function ACL rather than changing privileges on the function already attached to Supabase Auth. It still restricts inherited PUBLIC/anon execution of `is_admin()` while granting the required authenticated/service_role execution.

The full test transaction was rolled back. A follow-up query confirmed the temporary schema was absent and Testing remained at 1 order, 1 order item and 0 order messages. A separate read-only Production check still showed 0 orders, 0 order items, no `create_order_atomic(jsonb)` function and no `order_messages` table. No Production changes were made.

### Remaining validation

These rehearsals provide strong SQL/schema and core RPC-behaviour evidence against a clone of the inspected Production column, constraint and policy shapes. They are not a byte-for-byte clone of every Production extension, role membership, default privilege, or external dependency. They do not test browser checkout, live email delivery, the deployed Edge Function, or Cloudflare Production settings. Those operational checks remain outstanding and require their separate approval/access gates. Production remains unmodified.

### Additional read-only security review

Supabase security checks on Production report existing warnings for public/authenticated execution of several `SECURITY DEFINER` functions and disabled leaked-password protection. The order migration specifically removes inherited PUBLIC/anon execution from `is_admin()` while retaining authenticated execution required by existing RLS policies. It deliberately leaves the pre-existing `handle_new_user()` ACL unchanged because Production has an existing `auth.users.on_auth_user_created` trigger attached to that function. The existing anonymous `submit_account_email_recovery` RPC is a separate pre-existing feature with a three-requests-per-contact-email-per-24-hours check; it is not changed by this order migration.

The Testing security check reports the new order RPCs as authenticated SECURITY DEFINER functions. This is expected for the current design because checkout, status updates and message sending are called as authenticated RPCs and enforce identity/ownership/admin checks inside the function bodies. These findings must remain documented and should be re-reviewed after the Production migration. Leaked-password protection is a separate Auth dashboard setting and remains outstanding.

## Latest verification (1 December 2026)

- The application verification run #1347 completed successfully on commit `9599f072db196b1d53e972402b485af85a5ff84f`.
- The Cloudflare Isolated Preview run #41 completed successfully on that same commit as an isolated demo build. Dedicated preview Worker configuration and deployment were skipped because preview deployment credentials were unavailable; this is not evidence of a live Preview Worker deployment.
- The `Workers Builds: the-grand-line-archive` check also completed successfully on that commit.
- A subsequent migration-only hardening change on commit `a9a918ebb9a133b9bc0e72974775f1bdf5db12e5` preserves the existing Auth trigger function ACL. Its full constraint/runtime rehearsal passed and was rolled back, with Testing data unchanged. Fresh GitHub checks for this latest commit are required before merge.
- Production Supabase remains unchanged. No Production migration, Edge Function deployment, or Cloudflare Production deployment has been performed.

## Independent Production migration review (1 December 2026)

A read-only review of the live Production catalog found that the proposed migration attempted to alter two policies on the legacy `public.messages` table (`Users can send messages` and `Users can view their own messages`) that do not exist in Production. Those statements would have caused the migration to stop with an error before completion.

The migration has therefore been corrected in the PR branch to leave the separate legacy `messages` subsystem unchanged. The live Production `orders` and `order_items` tables have nullable legacy `card_id` and the expected legacy columns; the inspected `products` table contains the fields required by the checkout RPC, and `profiles.display_name` exists. Production's existing `is_admin()` and `handle_new_user()` definitions were also inspected read-only.

This correction is limited to removing unsupported policy alterations; it does not apply the migration or change Production. The final ACL adjustment also preserves the existing Auth trigger function privileges after confirming that `auth.users.on_auth_user_created` references `public.handle_new_user()`. The final migration was rehearsed against a rollback-only legacy-schema clone with the inspected Production constraints and policies, and the end-to-end RPC assertions passed. Fresh GitHub checks for the final migration commit remain required.

## Explicit approval gates

The owner has explicitly authorised continuing with the launch preparation despite the absence of a Production backup. This does not authorise Production deployment. Any database migration must still be proven compatible and reviewed against the live schema, and the exact migration effects must be reported before execution. Auth, Storage, Edge Function secrets, Cloudflare configuration and Production deployment remain separate operational steps; dashboard-only actions must be identified honestly.
