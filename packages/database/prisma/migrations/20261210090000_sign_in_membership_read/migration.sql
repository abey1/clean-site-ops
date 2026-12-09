-- Sign-in must list one person's memberships before a business is selected.
-- UserRole stays under business row security for every other query.
-- This read is an extra SELECT policy for app_api, and it matches only while
-- the transaction has set app.sign_in_user_id to that same person.
-- Writes still require the business context. No table is added.

CREATE OR REPLACE FUNCTION public.current_sign_in_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  raw text;
BEGIN
  raw := pg_catalog.current_setting('app.sign_in_user_id', true);
  IF raw IS NULL OR pg_catalog.btrim(raw) = '' THEN
    RETURN NULL;
  END IF;
  IF raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  IF raw::uuid = '00000000-0000-0000-0000-000000000000'::uuid THEN
    RETURN NULL;
  END IF;
  RETURN raw::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.current_sign_in_user_id() IS
  'Transaction-local app.sign_in_user_id. Missing or invalid values return NULL.';

REVOKE ALL ON FUNCTION public.current_sign_in_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_sign_in_user_id() TO app_api;

DROP POLICY IF EXISTS sign_in_membership_read ON public."UserRole";
CREATE POLICY sign_in_membership_read ON public."UserRole"
  FOR SELECT
  TO app_api
  USING ("userId" = public.current_sign_in_user_id());
