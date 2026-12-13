-- Apply after the Release 1 tables exist, in the same migration transaction.
-- This file does not create tables. Running it before the tables exist fails.
-- Re-running replaces the business_isolation policy and keeps FORCE as declared.
-- Do not weaken these policies in a later migration without a security review.

DO $ready$
BEGIN
  IF to_regclass('public."Business"') IS NULL OR to_regclass('public."Site"') IS NULL THEN
    RAISE EXCEPTION 'business-policies.sql runs after the business tables are created';
  END IF;
END
$ready$;

SELECT public.apply_business_root_rls('public."Business"');

SELECT public.apply_direct_business_rls('public."UserRole"');
-- Sign-in lists one user's roles before a business is chosen. The policy is
-- created in 20261210090000_sign_in_membership_read. Re-applying business
-- isolation above does not remove that extra SELECT policy.
SELECT public.apply_direct_business_rls('public."BusinessOwnerProfile"');
SELECT public.apply_direct_business_rls('public."SupervisorProfile"');
SELECT public.apply_direct_business_rls('public."ReceptionistProfile"');
SELECT public.apply_direct_business_rls('public."CleanerProfile"');
SELECT public.apply_direct_business_rls('public."Equipment"');
SELECT public.apply_direct_business_rls('public."SupplyItem"');
SELECT public.apply_direct_business_rls('public."SupplyRequest"');
SELECT public.apply_direct_business_rls('public."Attachment"');
SELECT public.apply_direct_business_rls('public."AuditEvent"');
SELECT public.apply_direct_business_rls('public."Invitation"');
-- Acceptance reads one invitation by its token hash before a business is
-- selected. The policy is created in 20261213114000_invitation_token_read.
-- Re-applying business isolation above does not remove that extra SELECT policy.
SELECT public.apply_direct_business_rls('public."Conversation"');
SELECT public.apply_direct_business_rls('public."NotificationPreference"');
SELECT public.apply_direct_business_rls('public."Subscription"');

SELECT public.apply_business_rls(
  'public."Site"',
  '"businessId" = public.current_business_id()',
  $check$
    "businessId" = public.current_business_id()
    AND (
      "supervisorId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."SupervisorProfile" AS profile
        WHERE profile."userId" = "supervisorId"
          AND profile."businessId" = "businessId"
      )
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."PublicReport"',
  '"businessId" = public.current_business_id()',
  $check$
    "businessId" = public.current_business_id()
    AND (
      "qrLabelId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."QRLabel" AS label
        WHERE label.id = "qrLabelId"
          AND label."siteId" = "siteId"
      )
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Notification"',
  '"businessId" = public.current_business_id()',
  $check$
    "businessId" = public.current_business_id()
    AND EXISTS (
      SELECT 1
      FROM public."UserRole" AS membership
      WHERE membership."userId" = "recipientUserId"
        AND membership."businessId" = "businessId"
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."OutboxEvent"',
  '"businessId" IS NOT NULL AND "businessId" = public.current_business_id()',
  '"businessId" IS NOT NULL AND "businessId" = public.current_business_id()',
  true
);

-- QRLabel is readable by app_owner without a business context so
-- submit_public_report can resolve a token. Runtime roles stay on the
-- business policy. See submit-public-report.sql.
SELECT public.apply_business_rls(
  'public."QRLabel"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."ShiftSchedule"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."SiteAssignment"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."ShiftSchedule" AS schedule
      JOIN public."Site" AS site ON site.id = schedule."siteId"
      WHERE schedule.id = "shiftScheduleId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."CleanerProfile" AS cleaner
      WHERE cleaner."userId" = "cleanerUserId"
        AND cleaner."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."ShiftSchedule" AS schedule
      JOIN public."Site" AS site ON site.id = schedule."siteId"
      WHERE schedule.id = "shiftScheduleId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."CleanerProfile" AS cleaner
      WHERE cleaner."userId" = "cleanerUserId"
        AND cleaner."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Attendance"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      JOIN public."SiteAssignment" AS assignment ON assignment.id = "siteAssignmentId"
      JOIN public."ShiftSchedule" AS schedule ON schedule.id = assignment."shiftScheduleId"
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
        AND schedule."siteId" = site.id
        AND assignment."cleanerUserId" = "cleanerUserId"
        AND ("shiftScheduleId" IS NULL OR "shiftScheduleId" = assignment."shiftScheduleId")
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      JOIN public."SiteAssignment" AS assignment ON assignment.id = "siteAssignmentId"
      JOIN public."ShiftSchedule" AS schedule ON schedule.id = assignment."shiftScheduleId"
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
        AND schedule."siteId" = site.id
        AND assignment."cleanerUserId" = "cleanerUserId"
        AND ("shiftScheduleId" IS NULL OR "shiftScheduleId" = assignment."shiftScheduleId")
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."QRReplacement"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."QRLabel" AS label
      WHERE label.id = "oldQRLabelId"
        AND label."siteId" = "siteId"
    )
    AND (
      "newQRLabelId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."QRLabel" AS label
        WHERE label.id = "newQRLabelId"
          AND label."siteId" = "siteId"
      )
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."QRLabel" AS label
      WHERE label.id = "oldQRLabelId"
        AND label."siteId" = "siteId"
    )
    AND (
      "newQRLabelId" IS NULL
      OR EXISTS (
        SELECT 1
        FROM public."QRLabel" AS label
        WHERE label.id = "newQRLabelId"
          AND label."siteId" = "siteId"
      )
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."EquipmentFault"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
        AND equipment."siteId" = "siteId"
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
        AND equipment."siteId" = "siteId"
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."EquipmentQRLabel"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Equipment" AS equipment
      WHERE equipment.id = "equipmentId"
        AND equipment."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."SupplyRequestLine"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."SupplyRequest" AS request
      JOIN public."SupplyItem" AS item ON item.id = "supplyItemId"
      WHERE request.id = "supplyRequestId"
        AND request."businessId" = public.current_business_id()
        AND item."businessId" = request."businessId"
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."SupplyRequest" AS request
      JOIN public."SupplyItem" AS item ON item.id = "supplyItemId"
      WHERE request.id = "supplyRequestId"
        AND request."businessId" = public.current_business_id()
        AND item."businessId" = request."businessId"
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionTemplate"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionTemplateItem"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."InspectionTemplate" AS template
      JOIN public."Site" AS site ON site.id = template."siteId"
      WHERE template.id = "templateId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."InspectionTemplate" AS template
      JOIN public."Site" AS site ON site.id = template."siteId"
      WHERE template.id = "templateId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Inspection"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Site" AS site
      WHERE site.id = "siteId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionItemResult"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Inspection" AS inspection
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE inspection.id = "inspectionId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Inspection" AS inspection
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE inspection.id = "inspectionId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."InspectionResponse"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."InspectionItemResult" AS item
      JOIN public."Inspection" AS inspection ON inspection.id = item."inspectionId"
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE item.id = "inspectionItemResultId"
        AND site."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."InspectionItemResult" AS item
      JOIN public."Inspection" AS inspection ON inspection.id = item."inspectionId"
      JOIN public."Site" AS site ON site.id = inspection."siteId"
      WHERE item.id = "inspectionItemResultId"
        AND site."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."ConversationParticipant"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."UserRole" AS membership
      WHERE membership."userId" = "userId"
        AND membership."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
    AND EXISTS (
      SELECT 1
      FROM public."UserRole" AS membership
      WHERE membership."userId" = "userId"
        AND membership."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."Message"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Conversation" AS conversation
      WHERE conversation.id = "conversationId"
        AND conversation."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."MessageRead"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Message" AS message
      JOIN public."Conversation" AS conversation ON conversation.id = message."conversationId"
      WHERE message.id = "messageId"
        AND conversation."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Message" AS message
      JOIN public."Conversation" AS conversation ON conversation.id = message."conversationId"
      WHERE message.id = "messageId"
        AND conversation."businessId" = public.current_business_id()
    )
  $check$,
  true
);

SELECT public.apply_business_rls(
  'public."NotificationDelivery"',
  $using$
    EXISTS (
      SELECT 1
      FROM public."Notification" AS notification
      WHERE notification.id = "notificationId"
        AND notification."businessId" = public.current_business_id()
    )
  $using$,
  $check$
    EXISTS (
      SELECT 1
      FROM public."Notification" AS notification
      WHERE notification.id = "notificationId"
        AND notification."businessId" = public.current_business_id()
    )
  $check$,
  true
);
