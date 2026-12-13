import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";

describe("Version 10 constraints", { concurrency: 1, timeout: 30000 }, () => {
  it("rejects a second open attendance, a rewritten check-in, and the other missing rules", () => {
    admin(sql);
    assert.equal(Number(admin(`SELECT count(*) FROM "User" WHERE email LIKE 'tec001-constraint%@example.test'`).trim()), 0);
  });
});

const sql = `
DO $$
DECLARE
  user_id uuid := gen_random_uuid();
  other_user_id uuid := gen_random_uuid();
  business_id uuid := gen_random_uuid();
  north_id uuid := gen_random_uuid();
  south_id uuid := gen_random_uuid();
  schedule_id uuid := gen_random_uuid();
  assignment_id uuid := gen_random_uuid();
  attendance_id uuid := gen_random_uuid();
  equipment_id uuid := gen_random_uuid();
  label_id uuid := gen_random_uuid();
  conversation_id uuid := gen_random_uuid();
  template_id uuid := gen_random_uuid();
  request_id uuid := gen_random_uuid();
  item_id uuid := gen_random_uuid();
  caught boolean;
BEGIN
  INSERT INTO "User" (id, name, email, "accountStatus", "createdAt", "updatedAt")
  VALUES
    (user_id, 'Constraint Cleaner', 'tec001-constraint@example.test', 'ACTIVE', now(), now()),
    (other_user_id, 'Constraint Other', 'tec001-constraint-other@example.test', 'ACTIVE', now(), now());
  INSERT INTO "Business" (id, "legalName", "businessEmail", timezone, status, "createdAt", "updatedAt")
  VALUES (business_id, 'Constraint Cleaning', 'tec001-office@example.test', 'Australia/Adelaide', 'ACTIVE', now(), now());
  INSERT INTO "Site" (id, "businessId", "siteCode", "siteName", "addressLine1", suburb, state, postcode, country, timezone, status, "createdByUserId", "createdAt", "updatedAt")
  VALUES
    (north_id, business_id, 'ND-1', 'North Depot', '10 North Street', 'Adelaide', 'SA', '5000', 'Australia', 'Australia/Adelaide', 'ACTIVE', user_id, now(), now()),
    (south_id, business_id, 'SD-1', 'South Depot', '11 North Street', 'Adelaide', 'SA', '5000', 'Australia', 'Australia/Adelaide', 'ACTIVE', user_id, now(), now());
  INSERT INTO "ShiftSchedule" (id, "siteId", "shiftName", "expectedDurationMinutes", "effectiveFrom", status, "createdByUserId", "createdAt", "updatedAt")
  VALUES (schedule_id, north_id, 'Morning', 480, DATE '2026-12-14', 'ACTIVE', user_id, now(), now());
  INSERT INTO "SiteAssignment" (id, "shiftScheduleId", "cleanerUserId", "startDate", "assignmentStatus", "createdByUserId", "createdAt", "updatedAt")
  VALUES (assignment_id, schedule_id, user_id, DATE '2026-12-14', 'ACTIVE', user_id, now(), now());
  INSERT INTO "Attendance" (
    id, "cleanerUserId", "siteId", "siteAssignmentId", "shiftScheduleId",
    "checkedInAt", "expectedDurationMinutes", "expectedFinishAt", "attendanceStatus", "createdAt", "updatedAt"
  ) VALUES (
    attendance_id, user_id, north_id, assignment_id, schedule_id,
    TIMESTAMPTZ '2026-12-14 09:00:00+00', 480, TIMESTAMPTZ '2026-12-14 17:00:00+00', 'CHECKED_IN', now(), now()
  );

  caught := false;
  BEGIN
    INSERT INTO "Attendance" (
      id, "cleanerUserId", "siteId", "siteAssignmentId", "shiftScheduleId",
      "checkedInAt", "expectedDurationMinutes", "expectedFinishAt", "attendanceStatus", "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid(), user_id, north_id, assignment_id, schedule_id,
      TIMESTAMPTZ '2026-12-14 10:00:00+00', 480, TIMESTAMPTZ '2026-12-14 18:00:00+00', 'CHECKED_IN', now(), now()
    );
  EXCEPTION WHEN unique_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'a second open attendance was stored'; END IF;

  caught := false;
  BEGIN
    UPDATE "Attendance" SET "checkedInAt" = "checkedInAt" + interval '1 minute' WHERE id = attendance_id;
  EXCEPTION WHEN check_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'check-in time was changed'; END IF;

  UPDATE "Attendance"
  SET "reminderSentAt" = now()
  WHERE id = attendance_id;
  UPDATE "Attendance"
  SET "attendanceStatus" = 'CHECKED_OUT',
      "checkedOutAt" = TIMESTAMPTZ '2026-12-14 17:00:00+00',
      "recordedDurationMinutes" = 480
  WHERE id = attendance_id;

  caught := false;
  BEGIN
    UPDATE "Attendance" SET "checkedOutAt" = "checkedOutAt" + interval '1 minute' WHERE id = attendance_id;
  EXCEPTION WHEN check_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'checked-out time was changed'; END IF;

  INSERT INTO "InspectionTemplate" (id, "templateName", "isActive", "siteId", "versionNumber", "createdByUserId", "createdAt", "updatedAt")
  VALUES (template_id, 'Daily', true, north_id, 1, user_id, now(), now());
  caught := false;
  BEGIN
    INSERT INTO "InspectionTemplate" (id, "templateName", "isActive", "siteId", "versionNumber", "createdByUserId", "createdAt", "updatedAt")
    VALUES (gen_random_uuid(), 'Daily again', true, north_id, 2, user_id, now(), now());
  EXCEPTION WHEN unique_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'a second active template was stored'; END IF;

  INSERT INTO "Conversation" (id, "businessId", "participantSetKey", "createdAt", "updatedAt")
  VALUES (conversation_id, business_id, 'tec001', now(), now());
  INSERT INTO "ConversationParticipant" (id, "conversationId", "userId", "isInitiator", "joinedAt", "createdAt", "updatedAt")
  VALUES (gen_random_uuid(), conversation_id, user_id, true, now(), now(), now());
  caught := false;
  BEGIN
    INSERT INTO "ConversationParticipant" (id, "conversationId", "userId", "isInitiator", "joinedAt", "createdAt", "updatedAt")
    VALUES (gen_random_uuid(), conversation_id, other_user_id, true, now(), now(), now());
  EXCEPTION WHEN unique_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'a second initiator was stored'; END IF;

  INSERT INTO "Equipment" (id, "businessId", "siteId", "equipmentName", "conditionStatus", "createdByUserId", "createdAt", "updatedAt")
  VALUES (equipment_id, business_id, north_id, 'Vacuum', 'GOOD', user_id, now(), now());
  caught := false;
  BEGIN
    INSERT INTO "EquipmentFault" (id, "equipmentId", "siteId", "reportedByUserId", "faultTitle", description, "createdAt", "updatedAt")
    VALUES (gen_random_uuid(), equipment_id, south_id, user_id, 'Belt', 'The belt slipped', now(), now());
  EXCEPTION WHEN foreign_key_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'a fault was stored on another site'; END IF;

  INSERT INTO "QRLabel" (id, "siteId", "labelNumber", "locationDescription", "labelStatus", "tokenHash", "keyVersion", "createdAt", "updatedAt")
  VALUES (label_id, north_id, 1, 'North Depot', 'ACTIVE', 'tec001-token', 1, now(), now());
  caught := false;
  BEGIN
    INSERT INTO "PublicReport" (id, "businessId", "siteId", "qrLabelId", "reportType", description, "createdAt", "updatedAt")
    VALUES (gen_random_uuid(), business_id, south_id, label_id, 'CLEANING_ATTENTION', 'Wrong site', now(), now());
  EXCEPTION WHEN foreign_key_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'a report used a label from another site'; END IF;

  caught := false;
  BEGIN
    UPDATE "ShiftSchedule" SET "effectiveTo" = DATE '2026-12-01' WHERE id = schedule_id;
  EXCEPTION WHEN check_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'a shift ended before it started'; END IF;

  INSERT INTO "SupplyItem" (id, "businessId", "itemName", "unitOfMeasure", "isActive", "createdAt", "updatedAt")
  VALUES (item_id, business_id, 'Bags', 'box', true, now(), now());
  INSERT INTO "SupplyRequest" (id, "businessId", "siteId", "requestedByUserId", "createdAt", "updatedAt")
  VALUES (request_id, business_id, north_id, user_id, now(), now());
  caught := false;
  BEGIN
    INSERT INTO "SupplyRequestLine" (id, "supplyRequestId", "supplyItemId", "requestedQuantity", "unitOfMeasureSnapshot", "createdAt", "updatedAt")
    VALUES (gen_random_uuid(), request_id, item_id, -1, 'box', now(), now());
  EXCEPTION WHEN check_violation THEN
    caught := true;
  END;
  IF NOT caught THEN RAISE EXCEPTION 'a negative quantity was stored'; END IF;

  DELETE FROM "SupplyRequestLine" WHERE "supplyRequestId" = request_id;
  DELETE FROM "SupplyRequest" WHERE id = request_id;
  DELETE FROM "SupplyItem" WHERE id = item_id;
  DELETE FROM "PublicReport" WHERE "businessId" = business_id;
  DELETE FROM "QRLabel" WHERE id = label_id;
  DELETE FROM "EquipmentFault" WHERE "equipmentId" = equipment_id;
  DELETE FROM "Equipment" WHERE id = equipment_id;
  DELETE FROM "ConversationParticipant" WHERE "conversationId" = conversation_id;
  DELETE FROM "Conversation" WHERE id = conversation_id;
  DELETE FROM "InspectionTemplate" WHERE "siteId" IN (north_id, south_id);
  DELETE FROM "Attendance" WHERE id = attendance_id;
  DELETE FROM "SiteAssignment" WHERE id = assignment_id;
  DELETE FROM "ShiftSchedule" WHERE id = schedule_id;
  DELETE FROM "Site" WHERE "businessId" = business_id;
  DELETE FROM "Business" WHERE id = business_id;
  DELETE FROM "User" WHERE id IN (user_id, other_user_id);
END $$;
`;

function admin(statement) {
  return execFileSync(
    "docker",
    ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-v", "ON_ERROR_STOP=1"],
    { input: statement, encoding: "utf8" },
  );
}
