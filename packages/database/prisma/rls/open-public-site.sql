-- Read the site name for one ACTIVE logical site QRLabel.
-- The caller cannot pass a business id, and this function does not insert a report.

CREATE OR REPLACE FUNCTION public.open_public_site(p_token_hash text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  site_name text;
  matches integer;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.btrim(p_token_hash) = '' THEN
    RAISE EXCEPTION 'public site token is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT count(*)
    INTO matches
  FROM public."QRLabel" AS label
  WHERE label."tokenHash" = p_token_hash
    AND label."labelStatus" = 'ACTIVE';

  IF matches <> 1 THEN
    RAISE EXCEPTION 'public site token is not an active site label'
      USING ERRCODE = '22023';
  END IF;

  SELECT site."siteName"
    INTO site_name
  FROM public."QRLabel" AS label
  JOIN public."Site" AS site ON site.id = label."siteId"
  WHERE label."tokenHash" = p_token_hash
    AND label."labelStatus" = 'ACTIVE';

  RETURN site_name;
END;
$$;

REVOKE ALL ON FUNCTION public.open_public_site(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.open_public_site(text) FROM app_api, app_worker, app_reporting;
GRANT EXECUTE ON FUNCTION public.open_public_site(text) TO app_public_report;

COMMENT ON FUNCTION public.open_public_site(text) IS
  'Open the public page for one ACTIVE logical site QRLabel. Returns the site name only. The caller cannot pass a business id, and no report is inserted.';
