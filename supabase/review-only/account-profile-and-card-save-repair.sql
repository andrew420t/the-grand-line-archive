-- Testing-only repair for account profile saves and Quick Add card metadata.
-- Apply only after reviewing the target project's existing RLS policies and grants.
-- This migration is additive and idempotent. It does not modify existing rows.
-- Do not run against Production without a separate security/schema review.

BEGIN;

-- Account settings updates display_name and avatar_key for the signed-in user.
-- Keep the existing profiles RLS policy (which must restrict UPDATE to id = auth.uid()).
-- Column-level UPDATE is deliberately narrower than granting UPDATE on every profile field.
GRANT UPDATE (display_name, avatar_key)
  ON TABLE public.profiles TO authenticated;

-- Quick Add sends these optional One Piece card details only after checking that
-- the columns exist. Missing any one of them currently blocks saving the product.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS color text,
  ADD COLUMN IF NOT EXISTS power integer,
  ADD COLUMN IF NOT EXISTS cost integer,
  ADD COLUMN IF NOT EXISTS card_type text,
  ADD COLUMN IF NOT EXISTS effect_text text,
  ADD COLUMN IF NOT EXISTS counter integer,
  ADD COLUMN IF NOT EXISTS trigger_text text,
  ADD COLUMN IF NOT EXISTS attributes text,
  ADD COLUMN IF NOT EXISTS language text,
  ADD COLUMN IF NOT EXISTS classification text,
  ADD COLUMN IF NOT EXISTS variant_label text,
  ADD COLUMN IF NOT EXISTS catalogue_match_id text,
  ADD COLUMN IF NOT EXISTS catalogue_printing_key text,
  ADD COLUMN IF NOT EXISTS catalogue_reference_image_url text,
  ADD COLUMN IF NOT EXISTS catalogue_reference_image_source text;

COMMIT;

-- Post-apply verification (run separately; read-only):
-- SELECT column_name, data_type
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'products'
--   AND column_name IN (
--     'color','power','cost','card_type','effect_text','counter','trigger_text',
--     'attributes','language','classification','variant_label','catalogue_match_id',
--     'catalogue_printing_key','catalogue_reference_image_url',
--     'catalogue_reference_image_source'
--   )
-- ORDER BY column_name;
--
-- SELECT grantee, table_name, column_name, privilege_type
-- FROM information_schema.column_privileges
-- WHERE table_schema = 'public' AND table_name = 'profiles'
--   AND grantee = 'authenticated' AND privilege_type = 'UPDATE';
