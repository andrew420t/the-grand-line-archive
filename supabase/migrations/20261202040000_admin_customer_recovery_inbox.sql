-- Admin customer directory and forgotten-email recovery inbox.
-- Additive only: no auth identities, profiles, orders or existing customer data are deleted.

BEGIN;

CREATE TABLE IF NOT EXISTS public.account_recovery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL,
  contact_email text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'reviewing', 'resolved', 'closed')),
  admin_response text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS account_recovery_requests_latest_idx
  ON public.account_recovery_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS account_recovery_requests_contact_idx
  ON public.account_recovery_requests (lower(contact_email), created_at DESC);

ALTER TABLE public.account_recovery_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Administrators read account recovery requests" ON public.account_recovery_requests;
CREATE POLICY "Administrators read account recovery requests"
  ON public.account_recovery_requests
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Administrators update account recovery requests" ON public.account_recovery_requests;
CREATE POLICY "Administrators update account recovery requests"
  ON public.account_recovery_requests
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.account_recovery_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.account_recovery_requests TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_account_email_recovery(
  p_display_name text,
  p_contact_email text,
  p_details text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_name text := left(btrim(coalesce(p_display_name, '')), 80);
  v_email text := lower(btrim(coalesce(p_contact_email, '')));
  v_details text := left(btrim(coalesce(p_details, '')), 1000);
  v_id uuid;
  v_recent integer;
BEGIN
  IF char_length(v_name) < 2 THEN
    RAISE EXCEPTION 'Enter the name shown on your account.';
  END IF;
  IF v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}$' THEN
    RAISE EXCEPTION 'Enter a valid contact email address.';
  END IF;

  SELECT count(*) INTO v_recent
  FROM public.account_recovery_requests
  WHERE lower(contact_email) = v_email
    AND created_at > now() - interval '24 hours';

  IF v_recent >= 3 THEN
    RAISE EXCEPTION 'Too many requests have been sent for this contact address. Please try again later.';
  END IF;

  INSERT INTO public.account_recovery_requests (display_name, contact_email, details)
  VALUES (v_name, v_email, nullif(v_details, ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_account_email_recovery(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_account_email_recovery(text, text, text) TO anon, authenticated;

COMMIT;
