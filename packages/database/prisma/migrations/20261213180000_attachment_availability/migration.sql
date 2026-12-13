-- An attachment stays unavailable until validation has recorded the type, size, and thumbnail.
-- An available photograph cannot have its stored identity replaced.
-- No new table or column.

CREATE FUNCTION public.guard_attachment_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.status = 'AVAILABLE' AND OLD.status IS DISTINCT FROM 'AVAILABLE' THEN
    IF NEW."thumbnailStorageKey" IS NULL
      OR NEW."fileSizeBytes" IS NULL
      OR NEW."fileSizeBytes" <= 0
      OR NEW."uploadedAt" IS NULL
      OR NEW."mimeType" NOT IN ('image/jpeg', 'image/png', 'image/webp')
    THEN
      RAISE EXCEPTION 'an attachment cannot become available before validation'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF OLD.status = 'AVAILABLE' AND (
    NEW."storageKey" IS DISTINCT FROM OLD."storageKey"
    OR NEW."mimeType" IS DISTINCT FROM OLD."mimeType"
    OR NEW."fileSizeBytes" IS DISTINCT FROM OLD."fileSizeBytes"
    OR NEW."thumbnailStorageKey" IS DISTINCT FROM OLD."thumbnailStorageKey"
    OR NEW."entityType" IS DISTINCT FROM OLD."entityType"
    OR NEW."entityId" IS DISTINCT FROM OLD."entityId"
  ) THEN
    RAISE EXCEPTION 'an available attachment cannot be overwritten'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_attachment_availability() FROM PUBLIC, app_reporting, app_public_report;
GRANT EXECUTE ON FUNCTION public.guard_attachment_availability() TO app_api, app_worker;

DROP TRIGGER IF EXISTS attachment_availability ON public."Attachment";
CREATE TRIGGER attachment_availability
  BEFORE UPDATE OF status, "storageKey", "mimeType", "fileSizeBytes", "thumbnailStorageKey", "entityType", "entityId"
  ON public."Attachment"
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_attachment_availability();
