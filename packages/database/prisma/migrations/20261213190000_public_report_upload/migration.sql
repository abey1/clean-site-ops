-- A public photograph is authorised only for a report created from the active site code.
-- The caller cannot choose the business, the site, or the storage path.
-- No new table or column.

CREATE FUNCTION public.public_report_business(
  p_report_id uuid,
  p_token_hash text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  label_id uuid;
  business_id uuid;
BEGIN
  IF p_report_id IS NULL OR p_token_hash IS NULL OR pg_catalog.btrim(p_token_hash) = '' THEN
    RAISE EXCEPTION 'public report upload is not authorised'
      USING ERRCODE = '22023';
  END IF;

  SELECT label.id, site."businessId"
    INTO label_id, business_id
  FROM public."QRLabel" AS label
  JOIN public."Site" AS site ON site.id = label."siteId"
  WHERE label."tokenHash" = p_token_hash
    AND label."labelStatus" = 'ACTIVE';

  IF business_id IS NULL THEN
    RAISE EXCEPTION 'public report upload is not authorised'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('app.business_id', business_id::text, true);

  IF NOT EXISTS (
    SELECT 1
    FROM public."PublicReport" AS report
    WHERE report.id = p_report_id
      AND report."businessId" = business_id
      AND report."qrLabelId" = label_id
  ) THEN
    RAISE EXCEPTION 'public report upload is not authorised'
      USING ERRCODE = '22023';
  END IF;

  RETURN business_id;
END;
$$;

CREATE FUNCTION public.authorise_public_report_upload(
  p_report_id uuid,
  p_business_id uuid,
  OUT attachment_id uuid,
  OUT storage_key text
) RETURNS record
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  label_id uuid;
  site_id uuid;
BEGIN
  IF p_report_id IS NULL OR p_business_id IS NULL THEN
    RAISE EXCEPTION 'public report upload is not authorised'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('app.business_id', p_business_id::text, true);

  SELECT report."qrLabelId", report."siteId"
    INTO label_id, site_id
  FROM public."PublicReport" AS report
  WHERE report.id = p_report_id
    AND report."businessId" = p_business_id;

  IF label_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public."QRLabel" AS label
    WHERE label.id = label_id
      AND label."siteId" = site_id
      AND label."labelStatus" = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'public report upload is not authorised'
      USING ERRCODE = '22023';
  END IF;

  SELECT attachment.id, attachment."storageKey"
    INTO attachment_id, storage_key
  FROM public."Attachment" AS attachment
  WHERE attachment."businessId" = p_business_id
    AND attachment."entityType" = 'PublicReport'
    AND attachment."entityId" = p_report_id
    AND attachment."uploadedByUserId" IS NULL
    AND attachment."deletedAt" IS NULL
    AND attachment.status IN ('PENDING_UPLOAD', 'PROCESSING', 'FAILED')
  ORDER BY attachment."createdAt"
  LIMIT 1;

  IF attachment_id IS NOT NULL THEN
    UPDATE public."Attachment"
    SET status = 'PENDING_UPLOAD',
        "updatedAt" = pg_catalog.now()
    WHERE id = attachment_id;
    RETURN;
  END IF;

  attachment_id := pg_catalog.gen_random_uuid();
  storage_key := 'businesses/' || p_business_id::text || '/attachments/' || attachment_id::text || '/original';
  INSERT INTO public."Attachment" (
    id,
    "businessId",
    "entityType",
    "entityId",
    "storageKey",
    "mimeType",
    status,
    "uploadedByUserId",
    "updatedAt"
  ) VALUES (
    attachment_id,
    p_business_id,
    'PublicReport',
    p_report_id,
    storage_key,
    'application/octet-stream',
    'PENDING_UPLOAD',
    NULL,
    pg_catalog.now()
  );
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.public_report_business(uuid, text) FROM PUBLIC, app_api, app_worker, app_reporting;
GRANT EXECUTE ON FUNCTION public.public_report_business(uuid, text) TO app_public_report;

REVOKE ALL ON FUNCTION public.authorise_public_report_upload(uuid, uuid) FROM PUBLIC, app_api, app_worker, app_reporting;
GRANT EXECUTE ON FUNCTION public.authorise_public_report_upload(uuid, uuid) TO app_public_report;
