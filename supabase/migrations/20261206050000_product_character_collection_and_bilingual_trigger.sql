-- Add explicit character collection assignment and bilingual trigger text.
-- Additive only. This file is a migration proposal and is not run by this change.

BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS character_collection_key text,
  ADD COLUMN IF NOT EXISTS trigger_text_en text,
  ADD COLUMN IF NOT EXISTS trigger_text_ja text;

-- Preserve legacy trigger text by placing it in the matching language field.
-- Do not guess a language when the existing product language is unknown.
UPDATE public.products
SET trigger_text_en = trigger_text
WHERE trigger_text_en IS NULL
  AND NULLIF(BTRIM(trigger_text), '') IS NOT NULL
  AND LOWER(COALESCE(language, '')) IN ('english', 'en', 'eng');

UPDATE public.products
SET trigger_text_ja = trigger_text
WHERE trigger_text_ja IS NULL
  AND NULLIF(BTRIM(trigger_text), '') IS NOT NULL
  AND LOWER(COALESCE(language, '')) IN ('japanese', 'ja', 'jp', 'jpn');

CREATE INDEX IF NOT EXISTS products_character_collection_key_idx
  ON public.products (character_collection_key)
  WHERE character_collection_key IS NOT NULL;

COMMIT;
