-- Remaining Version 10 constraints. Existing approved indexes are not recreated.
-- QR label columns are not dropped. Stop if any current row would violate a new rule.

DO $conflicts$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."Attendance"
    WHERE "attendanceStatus" = 'CHECKED_IN'
    GROUP BY "cleanerUserId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'a cleaner already has more than one open attendance; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public."InspectionTemplate"
    WHERE "isActive"
    GROUP BY "siteId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'a site already has more than one active inspection template; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public."ConversationParticipant"
    WHERE "isInitiator"
    GROUP BY "conversationId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'a conversation already has more than one initiator; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."EquipmentFault" AS fault
    JOIN public."Equipment" AS equipment ON equipment.id = fault."equipmentId"
    WHERE equipment."siteId" <> fault."siteId"
  ) THEN
    RAISE EXCEPTION 'an equipment fault already names a different site; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."PublicReport" AS report
    JOIN public."QRLabel" AS label ON label.id = report."qrLabelId"
    WHERE label."siteId" <> report."siteId"
  ) THEN
    RAISE EXCEPTION 'a public report already names a label from another site; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public."ShiftSchedule"
    WHERE "effectiveTo" IS NOT NULL AND "effectiveTo" < "effectiveFrom"
  ) OR EXISTS (
    SELECT 1 FROM public."SupplyRequestLine"
    WHERE "requestedQuantity" < 0
       OR ("approvedQuantity" IS NOT NULL AND "approvedQuantity" < 0)
  ) OR EXISTS (
    SELECT 1 FROM public."Attendance"
    WHERE "expectedDurationMinutes" < 0
       OR ("recordedDurationMinutes" IS NOT NULL AND "recordedDurationMinutes" < 0)
       OR "expectedFinishAt" < "checkedInAt"
       OR ("attendanceStatus" = 'CHECKED_IN' AND "checkedOutAt" IS NOT NULL)
       OR ("attendanceStatus" = 'CHECKED_OUT' AND "checkedOutAt" IS NULL)
  ) THEN
    RAISE EXCEPTION 'a row already breaks a Version 10 check; no rows were changed';
  END IF;
END
$conflicts$;

CREATE UNIQUE INDEX "Attendance_one_open_per_cleaner_idx"
  ON public."Attendance" ("cleanerUserId")
  WHERE "attendanceStatus" = 'CHECKED_IN';

CREATE UNIQUE INDEX "InspectionTemplate_one_active_per_site_idx"
  ON public."InspectionTemplate" ("siteId")
  WHERE "isActive";

CREATE UNIQUE INDEX "ConversationParticipant_one_initiator_idx"
  ON public."ConversationParticipant" ("conversationId")
  WHERE "isInitiator";

CREATE UNIQUE INDEX "Equipment_id_siteId_key"
  ON public."Equipment" (id, "siteId");

ALTER TABLE public."EquipmentFault"
  ADD CONSTRAINT "EquipmentFault_equipmentId_siteId_fkey"
  FOREIGN KEY ("equipmentId", "siteId")
  REFERENCES public."Equipment" (id, "siteId")
  ON DELETE RESTRICT
  ON UPDATE NO ACTION;

ALTER TABLE public."PublicReport"
  ADD CONSTRAINT "PublicReport_qrLabelId_siteId_fkey"
  FOREIGN KEY ("qrLabelId", "siteId")
  REFERENCES public."QRLabel" (id, "siteId")
  ON DELETE RESTRICT
  ON UPDATE NO ACTION;

ALTER TABLE public."Attendance"
  ADD CONSTRAINT "Attendance_duration_check"
  CHECK (
    "expectedDurationMinutes" >= 0
    AND ("recordedDurationMinutes" IS NULL OR "recordedDurationMinutes" >= 0)
    AND "expectedFinishAt" >= "checkedInAt"
  );

ALTER TABLE public."Attendance"
  ADD CONSTRAINT "Attendance_checkout_check"
  CHECK (
    ("attendanceStatus" = 'CHECKED_IN' AND "checkedOutAt" IS NULL)
    OR ("attendanceStatus" = 'CHECKED_OUT' AND "checkedOutAt" IS NOT NULL)
  );

ALTER TABLE public."ShiftSchedule"
  ADD CONSTRAINT "ShiftSchedule_effective_order_check"
  CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");

ALTER TABLE public."SupplyRequestLine"
  ADD CONSTRAINT "SupplyRequestLine_quantity_check"
  CHECK (
    "requestedQuantity" >= 0
    AND ("approvedQuantity" IS NULL OR "approvedQuantity" >= 0)
  );

CREATE OR REPLACE FUNCTION public.attendance_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW."cleanerUserId" IS DISTINCT FROM OLD."cleanerUserId"
     OR NEW."siteId" IS DISTINCT FROM OLD."siteId"
     OR NEW."siteAssignmentId" IS DISTINCT FROM OLD."siteAssignmentId"
     OR NEW."shiftScheduleId" IS DISTINCT FROM OLD."shiftScheduleId"
     OR NEW."checkedInAt" IS DISTINCT FROM OLD."checkedInAt"
     OR NEW."expectedDurationMinutes" IS DISTINCT FROM OLD."expectedDurationMinutes"
     OR NEW."expectedFinishAt" IS DISTINCT FROM OLD."expectedFinishAt"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
  THEN
    RAISE EXCEPTION 'attendance check-in details cannot change'
      USING ERRCODE = '23514';
  END IF;

  IF OLD."attendanceStatus" = 'CHECKED_OUT'
     AND (
       NEW."attendanceStatus" IS DISTINCT FROM OLD."attendanceStatus"
       OR NEW."checkedOutAt" IS DISTINCT FROM OLD."checkedOutAt"
       OR NEW."recordedDurationMinutes" IS DISTINCT FROM OLD."recordedDurationMinutes"
     )
  THEN
    RAISE EXCEPTION 'checked-out attendance cannot change'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.attendance_immutable() FROM PUBLIC, app_reporting, app_public_report;
GRANT EXECUTE ON FUNCTION public.attendance_immutable() TO app_api, app_worker;

DROP TRIGGER IF EXISTS attendance_immutable ON public."Attendance";
CREATE TRIGGER attendance_immutable
  BEFORE UPDATE ON public."Attendance"
  FOR EACH ROW
  EXECUTE FUNCTION public.attendance_immutable();
