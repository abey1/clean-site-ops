-- Acceptance must read one invitation from its token before a business is selected.
-- Invitation stays under business row security for every other query.
-- This read is an extra SELECT policy for app_api, and it matches only while
-- the transaction has set app.invitation_token_hash to that same hash.
-- Writes still require the business context. No table is added.

CREATE OR REPLACE FUNCTION public.current_invitation_token_hash()
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  raw text;
BEGIN
  raw := pg_catalog.current_setting('app.invitation_token_hash', true);
  IF raw IS NULL OR raw !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;
  RETURN raw;
END;
$$;

COMMENT ON FUNCTION public.current_invitation_token_hash() IS
  'Transaction-local app.invitation_token_hash. Missing or invalid values return NULL.';

REVOKE ALL ON FUNCTION public.current_invitation_token_hash() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_invitation_token_hash() TO app_api;

DROP POLICY IF EXISTS invitation_token_read ON public."Invitation";
CREATE POLICY invitation_token_read ON public."Invitation"
  FOR SELECT
  TO app_api
  USING ("tokenHash" = public.current_invitation_token_hash());
