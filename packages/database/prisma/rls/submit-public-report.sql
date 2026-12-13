-- Install in the same migration that creates QRLabel, Site, and PublicReport,
-- after prisma/rls/business-policies.sql.
--
-- The function resolves the business from the active label. The caller cannot
-- pass a business id. app_owner can read Site and QRLabel before that context
-- exists; runtime roles cannot. Writes remain business-checked.

DO $ready$
BEGIN
  IF to_regclass('public."QRLabel"') IS NULL
     OR to_regclass('public."Site"') IS NULL
     OR to_regclass('public."PublicReport"') IS NULL THEN
    RAISE EXCEPTION 'submit-public-report.sql runs after QRLabel, Site, and PublicReport exist';
  END IF;
END
$ready$;

DROP POLICY IF EXISTS owner_token_lookup ON public."QRLabel";
CREATE POLICY owner_token_lookup ON public."QRLabel"
  FOR SELECT
  TO app_owner
  USING (true);

DROP POLICY IF EXISTS owner_token_lookup ON public."Site";
CREATE POLICY owner_token_lookup ON public."Site"
  FOR SELECT
  TO app_owner
  USING (true);

CREATE OR REPLACE FUNCTION public.submit_public_report(
  p_token_hash text,
  p_report_type text,
  p_description text,
  p_location_detail text,
  p_reporter_name text,
  p_reporter_email text,
  p_reporter_phone text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  label_id uuid;
  site_id uuid;
  business_id uuid;
  report_id uuid;
  matches integer;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.btrim(p_token_hash) = ''
     OR p_description IS NULL OR pg_catalog.btrim(p_description) = '' THEN
    RAISE EXCEPTION 'public report token and description are required'
      USING ERRCODE = '22023';
  END IF;

  SELECT count(*)
    INTO matches
  FROM public."QRLabel" AS label
  WHERE label."tokenHash" = p_token_hash
    AND label."labelStatus" = 'ACTIVE';

  IF matches <> 1 THEN
    RAISE EXCEPTION 'public report token is not an active site label'
      USING ERRCODE = '22023';
  END IF;

  SELECT label.id, label."siteId", site."businessId"
    INTO label_id, site_id, business_id
  FROM public."QRLabel" AS label
  JOIN public."Site" AS site ON site.id = label."siteId"
  WHERE label."tokenHash" = p_token_hash
    AND label."labelStatus" = 'ACTIVE';

  PERFORM pg_catalog.set_config('app.business_id', business_id::text, true);

  INSERT INTO public."PublicReport" (
    id,
    "businessId",
    "siteId",
    "qrLabelId",
    "reportType",
    description,
    "locationDetail",
    "reporterName",
    "reporterEmail",
    "reporterPhone",
    "updatedAt"
  ) VALUES (
    pg_catalog.gen_random_uuid(),
    business_id,
    site_id,
    label_id,
    p_report_type::public."PublicReportType",
    p_description,
    p_location_detail,
    p_reporter_name,
    p_reporter_email,
    p_reporter_phone,
    pg_catalog.now()
  )
  RETURNING id INTO report_id;

  RETURN report_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) FROM app_api, app_worker, app_reporting;
GRANT EXECUTE ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) TO app_public_report;

COMMENT ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) IS
  'Anonymous public report. One ACTIVE logical site QRLabel resolves the business. The caller cannot pass a business id.';
