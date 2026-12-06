-- The photograph count runs as the table owner and is subject to business
-- row security. Set the row's business before counting, as public report
-- submission already does, so the count sees that business's photographs.

CREATE OR REPLACE FUNCTION public.enforce_photograph_maximum()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  purpose text;
  existing_count integer;
BEGIN
  IF NEW."deletedAt" IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW."entityType" = 'PublicReport' AND NEW."uploadedByUserId" IS NULL THEN
    purpose := 'public-anonymous';
  ELSIF NEW."entityType" = 'PublicReport' THEN
    purpose := 'public-completion';
  ELSIF NEW."entityType" IN ('EquipmentFault', 'Inspection', 'InspectionResponse') THEN
    purpose := NEW."entityType";
  ELSE
    RETURN NEW;
  END IF;

  PERFORM pg_catalog.set_config('app.business_id', NEW."businessId"::text, true);

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      NEW."entityType" || ':' || NEW."entityId"::text || ':' || purpose,
      0
    )
  );

  IF TG_OP = 'UPDATE'
     AND OLD."entityType" IS NOT DISTINCT FROM NEW."entityType"
     AND OLD."entityId" IS NOT DISTINCT FROM NEW."entityId"
     AND OLD."uploadedByUserId" IS NOT DISTINCT FROM NEW."uploadedByUserId"
     AND OLD."deletedAt" IS NOT DISTINCT FROM NEW."deletedAt" THEN
    RETURN NEW;
  END IF;

  SELECT count(*)
    INTO existing_count
  FROM public."Attachment" AS attachment
  WHERE attachment."entityType" = NEW."entityType"
    AND attachment."entityId" = NEW."entityId"
    AND attachment."deletedAt" IS NULL
    AND attachment.id IS DISTINCT FROM NEW.id
    AND (
      (purpose = 'public-anonymous' AND attachment."uploadedByUserId" IS NULL)
      OR (purpose = 'public-completion' AND attachment."uploadedByUserId" IS NOT NULL)
      OR purpose NOT IN ('public-anonymous', 'public-completion')
    );

  IF existing_count >= 3 THEN
    RAISE EXCEPTION 'a record may have at most three photographs'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_photograph_maximum() FROM PUBLIC, app_reporting, app_public_report;
GRANT EXECUTE ON FUNCTION public.enforce_photograph_maximum() TO app_api, app_worker;
