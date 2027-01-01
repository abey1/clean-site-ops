import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  closePrismaClients,
  getPrismaClient,
  type Prisma,
} from "@cleaning-platform/database";

import { withSeedBusinessContext } from "./context.js";

import { createAccountToken, hashAccountToken } from "../src/account-token.js";
import { createDefaultNotificationPreferences } from "../src/notification-catalogue.js";
import { hashPassword } from "../src/password.js";
import { attachmentKey, storeFixtureImage } from "./attachments.js";
import { SEED_PASSWORD, type SeedConfig } from "./config.js";
import { adelaideDateIso, adelaideLocalToUtc, adelaideParts, clock, dateOnly, monthsAgo } from "./dates.js";
import { EQUIPMENT_CATALOGUE, FAULT_TITLES } from "./fixtures/equipment.js";
import { BUSINESSES, type SeedBusinessFixture } from "./fixtures/businesses.js";
import { INSPECTION_NOTES, INSPECTION_RESPONSES, INSPECTION_TEMPLATES } from "./fixtures/inspections.js";
import { ACCESS_INSTRUCTIONS, SITES } from "./fixtures/locations.js";
import { MESSAGE_LINES } from "./fixtures/messages.js";
import { CLEANER_NAMES, cleanerEmail } from "./fixtures/people.js";
import { PUBLIC_REPORTS, PUBLIC_REPORTERS } from "./fixtures/reports.js";
import { SUPPLY_CATALOGUE } from "./fixtures/supplies.js";
import { fixtureId } from "./ids.js";

type Tx = Prisma.TransactionClient;

type EmailChange = { requested: string; allocated: string };

type SeededBusiness = {
  fixture: SeedBusinessFixture;
  businessId: string;
  ownerId: string;
  receptionistId: string;
  supervisorIds: string[];
  cleanerIds: string[];
  siteIds: string[];
  emails: Record<string, string>;
  qrTokens: Array<{ siteCode: string; token: string }>;
};

const SHIFT_PATTERNS = [
  { name: "Early Morning Cleaning", hour: 5, minute: 0, duration: 120, days: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] },
  { name: "Morning Office Cleaning", hour: 7, minute: 0, duration: 180, days: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] },
  { name: "Evening Commercial Cleaning", hour: 18, minute: 0, duration: 120, days: ["MONDAY", "WEDNESDAY", "FRIDAY"] },
] as const;

export async function runSeed(config: SeedConfig): Promise<void> {
  const prisma = getPrismaClient("app_api");
  const emailChanges: EmailChange[] = [];
  const passwordHash = hashPassword(SEED_PASSWORD);
  const seeded: SeededBusiness[] = [];

  for (const fixture of BUSINESSES) {
    const existing = await findExistingSeedBusiness(fixture);
    if (existing !== null) {
      await backfillAudits(existing, config.referenceDate);
      seeded.push(existing);
      continue;
    }
    const created = await createBusinessGraph(fixture, passwordHash, config, emailChanges);
    seeded.push(created);
  }

  await createNegativeAuthFixtures(passwordHash, config.referenceDate);
  writeOutputs(config, seeded, emailChanges);
  await closePrismaClients();
}

export async function refreshLiveAttendance(config: SeedConfig): Promise<number> {
  let refreshed = 0;
  for (const fixture of BUSINESSES) {
    const existing = await findExistingSeedBusiness(fixture);
    if (existing === null) continue;
    refreshed += await withSeedBusinessContext(existing.businessId, async (tx) => {
      const open = await tx.attendance.findMany({
        where: { attendanceStatus: "CHECKED_IN", cleanerUserId: { in: existing.cleanerIds } },
        select: { id: true, checkedInAt: true, expectedDurationMinutes: true },
      });
      const now = config.referenceDate;
      for (const row of open) {
        const checkedOutAt = now;
        const recorded = Math.max(1, Math.round((checkedOutAt.getTime() - row.checkedInAt.getTime()) / 60000));
        await tx.attendance.update({
          where: { id: row.id },
          data: {
            attendanceStatus: "CHECKED_OUT",
            checkedOutAt,
            recordedDurationMinutes: recorded,
          },
        });
      }
      return createLiveAttendance(tx, existing, config.referenceDate, true);
    });
  }
  await closePrismaClients();
  return refreshed;
}

async function findExistingSeedBusiness(fixture: SeedBusinessFixture): Promise<SeededBusiness | null> {
  const prisma = getPrismaClient("app_api");
  const owner = await prisma.user.findFirst({
    where: { email: { equals: fixture.owner.email, mode: "insensitive" } },
    select: { id: true },
  });
  if (owner === null || owner.id !== fixtureId(`user:${fixture.owner.email}`)) return null;
  return withSeedBusinessContext(fixtureId(`business:${fixture.key}`), async (tx) => {
    const business = await tx.business.findUnique({ where: { id: fixtureId(`business:${fixture.key}`) }, select: { id: true } });
    if (business === null) return null;
    const roles = await tx.userRole.findMany({
      where: { businessId: business.id },
      select: { userId: true, role: true },
    });
    const sites = await tx.site.findMany({ where: { businessId: business.id }, select: { id: true, siteCode: true }, orderBy: { siteCode: "asc" } });
    const labels = await tx.qRLabel.findMany({
      where: { labelStatus: "ACTIVE", site: { businessId: business.id } },
      select: { publicToken: true, site: { select: { siteCode: true } } },
    });
    return {
      fixture,
      businessId: business.id,
      ownerId: owner.id,
      receptionistId: roles.find((role) => role.role === "RECEPTIONIST")?.userId ?? "",
      supervisorIds: roles.filter((role) => role.role === "SUPERVISOR").map((role) => role.userId),
      cleanerIds: roles.filter((role) => role.role === "CLEANER").map((role) => role.userId),
      siteIds: sites.map((site) => site.id),
      emails: {},
      qrTokens: labels.flatMap((label) => label.publicToken === null ? [] : [{ siteCode: label.site.siteCode, token: label.publicToken }]),
    };
  });
}

async function createBusinessGraph(
  fixture: SeedBusinessFixture,
  passwordHash: string,
  config: SeedConfig,
  emailChanges: EmailChange[],
): Promise<SeededBusiness> {
  const businessId = fixtureId(`business:${fixture.key}`);
  const createdAt = monthsAgo(config.referenceDate, fixture.key === "afc" ? 14 : fixture.key === "ssc" ? 11 : 8);
  const ownerEmail = await allocateEmail(fixture.owner.email, fixtureId(`user:${fixture.owner.email}`), emailChanges);
  const ownerId = fixtureId(`user:${fixture.owner.email}`);

  return withSeedBusinessContext(businessId, async (tx) => {
    await tx.user.create({
      data: {
        id: ownerId,
        name: fixture.owner.name,
        email: ownerEmail,
        passwordHash,
        accountStatus: "ACTIVE",
        emailVerifiedAt: createdAt,
        lastLoginAt: config.referenceDate,
        createdAt,
      },
    });
    await tx.business.create({
      data: {
        id: businessId,
        legalName: fixture.legalName,
        tradingName: fixture.tradingName,
        businessEmail: fixture.businessEmail,
        addressLine1: fixture.addressLine1,
        suburb: fixture.suburb,
        state: "South Australia",
        postcode: fixture.postcode,
        country: "Australia",
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
        assetTagPrefix: fixture.assetTagPrefix,
        nextAssetTagNumber: 1,
        createdAt,
      },
    });
    await tx.userRole.create({ data: { id: fixtureId(`role:${fixture.key}:owner`), userId: ownerId, businessId, role: "BUSINESS_OWNER" } });
    await audit(tx, businessId, ownerId, "Business", businessId, "BUSINESS_CREATED", createdAt, { tradingName: fixture.tradingName });
    await audit(tx, businessId, ownerId, "User", ownerId, "USER_CREATED", createdAt, { role: "BUSINESS_OWNER" });
    await tx.businessOwnerProfile.create({
      data: { businessId, userId: ownerId, ownerTitle: "Managing Director", isPrimaryOwner: true, businessAccessLevel: "FULL" },
    });
    await tx.subscription.create({
      data: {
        id: fixtureId(`subscription:${fixture.key}`),
        businessId,
        plan: fixture.plan,
        status: "active",
        currentPeriodEnd: new Date(config.referenceDate.getTime() + 30 * 86_400_000),
      },
    });
    await createDefaultNotificationPreferences(tx, ownerId, businessId);

    const receptionistEmail = await allocateEmail(fixture.receptionist.email, fixtureId(`user:${fixture.receptionist.email}`), emailChanges);
    const receptionistId = fixtureId(`user:${fixture.receptionist.email}`);
    await createStaff(tx, {
      id: receptionistId,
      name: fixture.receptionist.name,
      email: receptionistEmail,
      passwordHash,
      businessId,
      role: "RECEPTIONIST",
      createdAt: monthsAgo(config.referenceDate, 10),
      employeeNumber: `${fixture.assetTagPrefix}-R01`,
    });

    const supervisorIds: string[] = [];
    for (const [index, supervisor] of fixture.supervisors.entries()) {
      const email = await allocateEmail(supervisor.email, fixtureId(`user:${supervisor.email}`), emailChanges);
      const id = fixtureId(`user:${supervisor.email}`);
      supervisorIds.push(id);
      await createStaff(tx, {
        id,
        name: supervisor.name,
        email,
        passwordHash,
        businessId,
        role: "SUPERVISOR",
        createdAt: monthsAgo(config.referenceDate, 9),
        employeeNumber: `${fixture.assetTagPrefix}-S${String(index + 1).padStart(2, "0")}`,
      });
    }

    const cleanerIds: string[] = [];
    for (let index = 0; index < fixture.cleanerCount; index += 1) {
      const number = fixture.cleanerStart + index;
      const preferred = cleanerEmail(number);
      const email = await allocateEmail(preferred, fixtureId(`user:${preferred}`), emailChanges);
      const id = fixtureId(`user:${preferred}`);
      cleanerIds.push(id);
      await createStaff(tx, {
        id,
        name: CLEANER_NAMES[number - 3] ?? `Cleaner ${number}`,
        email,
        passwordHash,
        businessId,
        role: "CLEANER",
        createdAt: monthsAgo(config.referenceDate, 6),
        employeeNumber: `${fixture.assetTagPrefix}-C${String(index + 1).padStart(2, "0")}`,
      });
    }

    const sites = SITES.filter((site) => site.businessKey === fixture.key);
    const siteIds: string[] = [];
    for (const [index, site] of sites.entries()) {
      const siteId = fixtureId(`site:${site.siteCode}`);
      siteIds.push(siteId);
      const status = index < fixture.activeSites ? "ACTIVE" : index === fixture.activeSites ? "DRAFT" : "INACTIVE";
      const supervisorId = status === "DRAFT" ? null : supervisorIds[index % supervisorIds.length]!;
      await tx.site.create({
        data: {
          id: siteId,
          businessId,
          siteCode: site.siteCode,
          siteName: site.siteName,
          clientName: site.clientName,
          addressLine1: site.addressLine1,
          suburb: site.suburb,
          state: "SA",
          postcode: site.postcode,
          country: "Australia",
          siteContactName: site.contactName,
          siteContactEmail: `${site.siteCode.toLowerCase()}@example.com`,
          supervisorId,
          timezone: "Australia/Adelaide",
          status,
          accessInstructions: ACCESS_INSTRUCTIONS[index % ACCESS_INSTRUCTIONS.length]!,
          createdByUserId: ownerId,
          createdAt: monthsAgo(config.referenceDate, 5),
        },
      });
      await audit(tx, businessId, ownerId, "Site", siteId, "SITE_CREATED", monthsAgo(config.referenceDate, 5), { siteCode: site.siteCode, status });
    }

    const seeded: SeededBusiness = {
      fixture,
      businessId,
      ownerId,
      receptionistId,
      supervisorIds,
      cleanerIds,
      siteIds,
      emails: {},
      qrTokens: [],
    };

    await createShiftsAndAssignments(tx, seeded, config.referenceDate);
    await createQrLabels(tx, seeded, config.referenceDate);
    await createSupplies(tx, seeded, config.referenceDate);
    await createEquipment(tx, seeded, config.referenceDate);
    await createInspections(tx, seeded, config.referenceDate);
    await createPublicReports(tx, seeded, config.referenceDate);
    await createAttendance(tx, seeded, config);
    await createLiveAttendance(tx, seeded, config.referenceDate, false);
    await createMessages(tx, seeded, config.referenceDate);
    await createNotifications(tx, seeded, config.referenceDate);
    await createInvitations(tx, seeded, config.referenceDate);
    await createOutbox(tx, seeded, config.referenceDate);
    await createAttachments(tx, seeded, config.referenceDate);
    return seeded;
  });
}

async function createStaff(
  tx: Tx,
  input: {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    businessId: string;
    role: "RECEPTIONIST" | "SUPERVISOR" | "CLEANER";
    createdAt: Date;
    employeeNumber: string;
  },
): Promise<void> {
  await tx.user.create({
    data: {
      id: input.id,
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      accountStatus: "ACTIVE",
      emailVerifiedAt: input.createdAt,
      createdAt: input.createdAt,
    },
  });
  await tx.userRole.create({
    data: { id: fixtureId(`role:${input.businessId}:${input.id}`), userId: input.id, businessId: input.businessId, role: input.role },
  });
  if (input.role === "RECEPTIONIST") {
    await tx.receptionistProfile.create({
      data: { businessId: input.businessId, userId: input.id, employeeNumber: input.employeeNumber, receptionLocation: "Head office", notes: "Development receptionist fixture." },
    });
  }
  if (input.role === "SUPERVISOR") {
    await tx.supervisorProfile.create({
      data: { businessId: input.businessId, userId: input.id, employeeNumber: input.employeeNumber, jobTitle: "Site Supervisor", supervisorStatus: "ACTIVE", notes: "Development supervisor fixture." },
    });
  }
  if (input.role === "CLEANER") {
    await tx.cleanerProfile.create({
      data: {
        businessId: input.businessId,
        userId: input.id,
        employeeNumber: input.employeeNumber,
        employmentStatus: "ACTIVE",
        startDate: dateOnly(adelaideDateIso(input.createdAt)),
        emergencyContactName: "Jordan Hale",
        notes: "Development cleaner fixture.",
      },
    });
  }
  await createDefaultNotificationPreferences(tx, input.id, input.businessId);
  await audit(tx, input.businessId, input.id, "User", input.id, "USER_CREATED", input.createdAt, { role: input.role });
}

async function createShiftsAndAssignments(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const sites = SITES.filter((site) => site.businessKey === seeded.fixture.key);
  const assignable = seeded.cleanerIds.length - 1;
  for (const [siteIndex, site] of sites.entries()) {
    const siteId = seeded.siteIds[siteIndex]!;
    for (const [patternIndex, pattern] of SHIFT_PATTERNS.entries()) {
      const shiftId = fixtureId(`shift:${site.siteCode}:${patternIndex}`);
      const status = patternIndex === 2 && siteIndex % 5 === 0 ? "PAUSED" : siteIndex === sites.length - 1 && patternIndex === 2 ? "CANCELLED" : "ACTIVE";
      await tx.shiftSchedule.create({
        data: {
          id: shiftId,
          siteId,
          shiftName: pattern.name,
          dayOfWeek: null,
          recurrenceRule: pattern.days.join(","),
          plannedStartTime: clock(pattern.hour, pattern.minute),
          expectedDurationMinutes: pattern.duration,
          effectiveFrom: dateOnly(adelaideDateIso(monthsAgo(reference, 4))),
          status,
          createdByUserId: seeded.ownerId,
        },
      });
      await audit(tx, seeded.businessId, seeded.ownerId, "ShiftSchedule", shiftId, "SHIFT_SCHEDULE_CREATED", monthsAgo(reference, 4), { shiftName: pattern.name, status });
      const siteStatus = siteIndex < seeded.fixture.activeSites ? "ACTIVE" : "OTHER";
      if (status !== "ACTIVE" || siteStatus !== "ACTIVE") continue;
      if (patternIndex === 2 && siteIndex % 4 === 0) continue;
      const first = seeded.cleanerIds[(siteIndex + patternIndex) % assignable]!;
      const second = seeded.cleanerIds[(siteIndex + patternIndex + 3) % assignable]!;
      await tx.siteAssignment.create({
        data: {
          id: fixtureId(`assignment:${site.siteCode}:${patternIndex}:a`),
          shiftScheduleId: shiftId,
          cleanerUserId: first,
          startDate: dateOnly(adelaideDateIso(monthsAgo(reference, 3))),
          endDate: patternIndex === 1 && siteIndex % 5 === 0 ? dateOnly(adelaideDateIso(reference)) : null,
          assignmentStatus: "ACTIVE",
          createdByUserId: seeded.ownerId,
        },
      });
      await audit(tx, seeded.businessId, seeded.ownerId, "SiteAssignment", fixtureId(`assignment:${site.siteCode}:${patternIndex}:a`), "SITE_ASSIGNMENT_CREATED", monthsAgo(reference, 3), { cleanerUserId: first });
      if (second !== first) {
        await tx.siteAssignment.create({
          data: {
            id: fixtureId(`assignment:${site.siteCode}:${patternIndex}:b`),
            shiftScheduleId: shiftId,
            cleanerUserId: second,
            startDate: dateOnly(adelaideDateIso(monthsAgo(reference, 3))),
            assignmentStatus: siteIndex % 4 === 0 ? "PAUSED" : "ACTIVE",
            createdByUserId: seeded.ownerId,
          },
        });
        if (siteIndex % 4 === 0) {
          await audit(tx, seeded.businessId, seeded.ownerId, "SiteAssignment", fixtureId(`assignment:${site.siteCode}:${patternIndex}:b`), "SITE_ASSIGNMENT_STATUS_UPDATED", monthsAgo(reference, 1), { assignmentStatus: "PAUSED" });
        }
      }
    }
  }
  const endedCleaner = seeded.cleanerIds[1]!;
  const firstShift = fixtureId(`shift:${sites[0]!.siteCode}:1`);
  await tx.siteAssignment.create({
    data: {
      id: fixtureId(`assignment:${seeded.fixture.key}:ended`),
      shiftScheduleId: firstShift,
      cleanerUserId: endedCleaner,
      startDate: dateOnly(adelaideDateIso(monthsAgo(reference, 4))),
      endDate: dateOnly(adelaideDateIso(monthsAgo(reference, 1))),
      assignmentStatus: "ENDED",
      createdByUserId: seeded.ownerId,
    },
  });
  await audit(tx, seeded.businessId, seeded.ownerId, "SiteAssignment", fixtureId(`assignment:${seeded.fixture.key}:ended`), "SITE_ASSIGNMENT_ENDED", monthsAgo(reference, 1), { assignmentStatus: "ENDED" });
  const futureShift = fixtureId(`shift:${sites[0]!.siteCode}:0`);
  await tx.siteAssignment.create({
    data: {
      id: fixtureId(`assignment:${seeded.fixture.key}:future`),
      shiftScheduleId: futureShift,
      cleanerUserId: seeded.cleanerIds[2]!,
      startDate: dateOnly(adelaideDateIso(new Date(reference.getTime() + 7 * 86_400_000))),
      assignmentStatus: "ACTIVE",
      createdByUserId: seeded.ownerId,
    },
  });
}

async function createQrLabels(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const sites = SITES.filter((site) => site.businessKey === seeded.fixture.key);
  for (const [index, site] of sites.entries()) {
    const draft = index === seeded.fixture.activeSites;
    if (draft) continue;
    const inactive = index > seeded.fixture.activeSites;
    const token = createAccountToken();
    const labelId = fixtureId(`qr:${site.siteCode}:1`);
    await tx.qRLabel.create({
      data: {
        id: labelId,
        siteId: seeded.siteIds[index]!,
        labelNumber: 1,
        locationDescription: inactive ? "Staff entrance" : "Main entrance",
        labelStatus: inactive ? "RETIRED" : "ACTIVE",
        printedAt: monthsAgo(reference, 2),
        installedAt: monthsAgo(reference, 2),
        activatedAt: monthsAgo(reference, 2),
        retiredAt: inactive ? monthsAgo(reference, 1) : null,
        tokenHash: hashAccountToken(token),
        publicToken: token,
        keyVersion: 1,
      },
    });
    if (!inactive) seeded.qrTokens.push({ siteCode: site.siteCode, token });
    await audit(tx, seeded.businessId, seeded.ownerId, "QRLabel", labelId, "QR_LABEL_REGISTERED", monthsAgo(reference, 2), { siteCode: site.siteCode });
  }

  const activeSiteId = seeded.siteIds[0]!;
  const oldLabel = await tx.qRLabel.findFirst({ where: { siteId: activeSiteId, labelStatus: "ACTIVE" } });
  if (oldLabel === null) return;
  if (seeded.fixture.key === "afc") {
    const replacementId = fixtureId(`qr-replacement:${seeded.fixture.key}:pending`);
    const newToken = createAccountToken();
    const newLabelId = fixtureId(`qr:${sites[0]!.siteCode}:2`);
    await tx.qRReplacement.create({
      data: {
        id: replacementId,
        siteId: activeSiteId,
        oldQRLabelId: oldLabel.id,
        initiatedByUserId: seeded.ownerId,
        replacementStatus: "PENDING",
        replacementNote: "Development pending replacement.",
      },
    });
    await tx.qRLabel.create({
      data: {
        id: newLabelId,
        siteId: activeSiteId,
        labelNumber: 2,
        locationDescription: "Staff noticeboard",
        replacementId,
        labelStatus: "PENDING",
        tokenHash: hashAccountToken(newToken),
        publicToken: newToken,
        keyVersion: 1,
      },
    });
    await tx.qRReplacement.update({ where: { id: replacementId }, data: { newQRLabelId: newLabelId } });
  }
  if (seeded.fixture.key === "ssc") {
    const replacementId = fixtureId(`qr-replacement:${seeded.fixture.key}:confirmed`);
    const newToken = createAccountToken();
    const newLabelId = fixtureId(`qr:${sites[0]!.siteCode}:2`);
    await tx.qRLabel.update({
      where: { id: oldLabel.id },
      data: { labelStatus: "RETIRED", retiredAt: reference },
    });
    await tx.qRReplacement.create({
      data: {
        id: replacementId,
        siteId: activeSiteId,
        oldQRLabelId: oldLabel.id,
        initiatedByUserId: seeded.ownerId,
        replacementStatus: "CONFIRMED",
        confirmedByUserId: seeded.ownerId,
        confirmedAt: reference,
        replacementNote: "Development confirmed replacement.",
      },
    });
    await tx.qRLabel.create({
      data: {
        id: newLabelId,
        siteId: activeSiteId,
        labelNumber: 2,
        locationDescription: "Reception area",
        replacementId,
        labelStatus: "ACTIVE",
        activatedAt: reference,
        tokenHash: hashAccountToken(newToken),
        publicToken: newToken,
        keyVersion: 1,
      },
    });
    await tx.qRReplacement.update({ where: { id: replacementId }, data: { newQRLabelId: newLabelId } });
  }
  if (seeded.fixture.key === "hfc") {
    await tx.qRReplacement.create({
      data: {
        id: fixtureId(`qr-replacement:${seeded.fixture.key}:cancelled`),
        siteId: activeSiteId,
        oldQRLabelId: oldLabel.id,
        initiatedByUserId: seeded.ownerId,
        replacementStatus: "CANCELLED",
        replacementNote: "Development cancelled replacement.",
      },
    });
  }
}

async function createSupplies(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const items = SUPPLY_CATALOGUE.slice(0, seeded.fixture.supplyItems);
  for (const [index, item] of items.entries()) {
    await tx.supplyItem.create({
      data: {
        id: fixtureId(`supply:${seeded.fixture.key}:${index}`),
        businessId: seeded.businessId,
        itemCode: `${seeded.fixture.assetTagPrefix}-${String(index + 1).padStart(3, "0")}`,
        itemName: item[0],
        unitOfMeasure: item[1],
        category: item[2],
        description: `${item[0]} for routine commercial cleaning.`,
        isActive: index < items.length - 2,
      },
    });
  }
  const activeSites = seeded.siteIds.slice(0, seeded.fixture.activeSites);
  const statuses = ["SUBMITTED", "UNDER_REVIEW", "CHANGES_REQUESTED", "APPROVED", "DECLINED"] as const;
  for (let index = 0; index < seeded.fixture.supplyRequests; index += 1) {
    const status = statuses[index % statuses.length]!;
    const requestId = fixtureId(`supply-request:${seeded.fixture.key}:${index}`);
    const submittedAt = new Date(reference.getTime() - (index % 60) * 86_400_000);
    const reviewed = status !== "SUBMITTED";
    await tx.supplyRequest.create({
      data: {
        id: requestId,
        businessId: seeded.businessId,
        siteId: activeSites[index % activeSites.length]!,
        requestedByUserId: seeded.cleanerIds[index % (seeded.cleanerIds.length - 1)]!,
        status,
        submittedAt,
        reviewedByUserId: reviewed ? seeded.supervisorIds[index % seeded.supervisorIds.length]! : null,
        reviewedAt: reviewed ? new Date(submittedAt.getTime() + 3_600_000) : null,
        approvedByUserId: status === "APPROVED" ? seeded.supervisorIds[index % seeded.supervisorIds.length]! : null,
        approvedAt: status === "APPROVED" ? new Date(submittedAt.getTime() + 7_200_000) : null,
        decisionNotes: status === "APPROVED"
          ? "Approved the gloves and rubbish bags. Reduced surface cleaner to three bottles because additional supplies are already available on site."
          : status === "DECLINED"
            ? "Declined because the requested items are already stocked on site."
            : status === "CHANGES_REQUESTED"
              ? "Please confirm the required glove sizes."
              : null,
      },
    });
    const lineCount = 1 + (index % 4);
    for (let line = 0; line < lineCount; line += 1) {
      const itemIndex = (index + line) % items.length;
      const requested = 2 + line;
      await tx.supplyRequestLine.create({
        data: {
          id: fixtureId(`supply-line:${seeded.fixture.key}:${index}:${line}`),
          supplyRequestId: requestId,
          supplyItemId: fixtureId(`supply:${seeded.fixture.key}:${itemIndex}`),
          requestedQuantity: requested,
          approvedQuantity: status === "APPROVED" ? Math.max(1, requested - (line === 0 ? 1 : 0)) : null,
          unitOfMeasureSnapshot: items[itemIndex]![1],
          amendedByUserId: status === "APPROVED" && line === 0 ? seeded.supervisorIds[0]! : null,
          amendedAt: status === "APPROVED" && line === 0 ? new Date(submittedAt.getTime() + 7_200_000) : null,
        },
      });
    }
  }
}

async function createEquipment(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  let tag = 1;
  const conditions = ["GOOD", "NEEDS_ATTENTION", "OUT_OF_SERVICE", "RETIRED"] as const;
  for (const [siteIndex, siteId] of seeded.siteIds.entries()) {
    for (let slot = 0; slot < 4; slot += 1) {
      const catalogue = EQUIPMENT_CATALOGUE[(siteIndex + slot) % EQUIPMENT_CATALOGUE.length]!;
      const equipmentId = fixtureId(`equipment:${seeded.fixture.key}:${siteIndex}:${slot}`);
      const token = createAccountToken();
      const assetTag = `${seeded.fixture.assetTagPrefix}-${String(tag).padStart(6, "0")}`;
      tag += 1;
      await tx.equipment.create({
        data: {
          id: equipmentId,
          businessId: seeded.businessId,
          siteId,
          assetTag,
          equipmentName: catalogue[0],
          serialNumber: `${seeded.fixture.assetTagPrefix}-SN-${siteIndex + 1}-${slot + 1}`,
          brand: catalogue[1],
          model: catalogue[2],
          purchaseDate: dateOnly(adelaideDateIso(monthsAgo(reference, 8))),
          lastServicedAt: monthsAgo(reference, 2),
          conditionStatus: conditions[(siteIndex + slot) % conditions.length]!,
          notes: "Development equipment fixture.",
          createdByUserId: seeded.ownerId,
          qrLabel: {
            create: {
              id: fixtureId(`equipment-qr:${equipmentId}`),
              tokenHash: hashAccountToken(token),
              keyVersion: 1,
              printedAt: slot === 0 ? monthsAgo(reference, 1) : null,
              lastReprintedAt: slot === 1 ? reference : null,
            },
          },
        },
      });
    }
  }
  await tx.business.update({ where: { id: seeded.businessId }, data: { nextAssetTagNumber: tag } });

  for (let index = 0; index < seeded.fixture.faults; index += 1) {
    const siteIndex = index % seeded.siteIds.length;
    const equipmentId = fixtureId(`equipment:${seeded.fixture.key}:${siteIndex}:0`);
    const done = index % 2 === 0;
    const reportedAt = new Date(reference.getTime() - (index % 90) * 86_400_000);
    await tx.equipmentFault.create({
      data: {
        id: fixtureId(`fault:${seeded.fixture.key}:${index}`),
        equipmentId,
        siteId: seeded.siteIds[siteIndex]!,
        reportedByUserId: seeded.cleanerIds[index % (seeded.cleanerIds.length - 1)]!,
        faultTitle: FAULT_TITLES[index % FAULT_TITLES.length]!,
        description: `${FAULT_TITLES[index % FAULT_TITLES.length]} during the scheduled clean.`,
        severity: (["LOW", "MEDIUM", "HIGH"] as const)[index % 3]!,
        status: done ? "DONE" : "PENDING",
        reportedAt,
        completedByUserId: done ? seeded.supervisorIds[index % seeded.supervisorIds.length]! : null,
        completedAt: done ? new Date(reportedAt.getTime() + 86_400_000) : null,
        resolutionNotes: done ? "The damaged vacuum hose was replaced and the equipment was tested successfully before returning it to service." : null,
      },
    });
  }
}

async function createInspections(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const sites = SITES.filter((site) => site.businessKey === seeded.fixture.key);
  const statuses = ["IN_PROGRESS", "SUBMITTED", "RESPONSE_PENDING", "COMPLETED"] as const;
  for (const [index, site] of sites.entries()) {
    const draft = index === seeded.fixture.activeSites;
    if (draft) continue;
    const templateId = fixtureId(`template:${site.siteCode}:1`);
    const labels = INSPECTION_TEMPLATES[site.template];
    await tx.inspectionTemplate.create({
      data: {
        id: templateId,
        templateName: `${site.siteName} checklist`,
        description: "Development inspection template.",
        isActive: true,
        siteId: seeded.siteIds[index]!,
        versionNumber: 1,
        createdByUserId: seeded.ownerId,
        createdAt: monthsAgo(reference, 3),
      },
    });
    for (const [itemIndex, label] of labels.entries()) {
      await tx.inspectionTemplateItem.create({
        data: {
          id: fixtureId(`template-item:${site.siteCode}:1:${itemIndex}`),
          templateId,
          itemLabel: label,
          expectedStandard: "The area meets the site cleaning standard.",
          sortOrder: itemIndex + 1,
        },
      });
    }
    const qr = await tx.qRLabel.findFirst({
      where: { siteId: seeded.siteIds[index]!, labelStatus: { in: ["ACTIVE", "RETIRED"] } },
      select: { id: true },
      orderBy: { labelNumber: "desc" },
    });
    if (qr === null) continue;
    const visits = index < 3 ? 4 : 3;
    for (let visit = 0; visit < visits; visit += 1) {
      const status = statuses[(index + visit) % statuses.length]!;
      const inspectionId = fixtureId(`inspection:${site.siteCode}:${visit}`);
      const scannedAt = new Date(reference.getTime() - (visit + 1) * 7 * 86_400_000);
      await tx.inspection.create({
        data: {
          id: inspectionId,
          siteId: seeded.siteIds[index]!,
          templateId,
          supervisorId: seeded.supervisorIds[index % seeded.supervisorIds.length]!,
          qrLabelId: qr.id,
          scannedAt,
          startedAt: scannedAt,
          submittedAt: status === "IN_PROGRESS" ? null : new Date(scannedAt.getTime() + 3_600_000),
          status,
          completedAt: status === "COMPLETED" ? new Date(scannedAt.getTime() + 86_400_000) : null,
        },
      });
      for (const [itemIndex] of labels.entries()) {
        const needsAttention = itemIndex === 0 && status !== "IN_PROGRESS";
        const resultId = fixtureId(`inspection-result:${site.siteCode}:${visit}:${itemIndex}`);
        await tx.inspectionItemResult.create({
          data: {
            id: resultId,
            inspectionId,
            templateItemId: fixtureId(`template-item:${site.siteCode}:1:${itemIndex}`),
            outcome: needsAttention ? "NEEDS_ATTENTION" : itemIndex === 1 ? "NOT_APPLICABLE" : "PASS",
            issueNotes: needsAttention ? INSPECTION_NOTES[index % INSPECTION_NOTES.length]! : null,
            responsibleCleanerId: needsAttention ? seeded.cleanerIds[index % (seeded.cleanerIds.length - 1)]! : null,
            status: needsAttention
              ? status === "COMPLETED"
                ? "APPROVED"
                : status === "RESPONSE_PENDING"
                  ? "RESPONSE_SUBMITTED"
                  : "OPEN"
              : "APPROVED",
          },
        });
        if (needsAttention && (status === "RESPONSE_PENDING" || status === "COMPLETED")) {
          await tx.inspectionResponse.create({
            data: {
              id: fixtureId(`inspection-response:${site.siteCode}:${visit}`),
              inspectionItemResultId: resultId,
              cleanerUserId: seeded.cleanerIds[index % (seeded.cleanerIds.length - 1)]!,
              responseText: INSPECTION_RESPONSES[index % INSPECTION_RESPONSES.length]!,
              respondedAt: new Date(scannedAt.getTime() + 7_200_000),
              reviewedByUserId: status === "COMPLETED" ? seeded.supervisorIds[index % seeded.supervisorIds.length]! : null,
              reviewedAt: status === "COMPLETED" ? new Date(scannedAt.getTime() + 10_800_000) : null,
              decision: status === "COMPLETED" ? "APPROVED" : null,
            },
          });
        }
      }
    }
    if (index === 0) {
      await tx.inspectionTemplate.update({ where: { id: templateId }, data: { isActive: false } });
      const nextTemplateId = fixtureId(`template:${site.siteCode}:2`);
      await tx.inspectionTemplate.create({
        data: {
          id: nextTemplateId,
          templateName: `${site.siteName} checklist`,
          description: "Development inspection template version 2.",
          isActive: true,
          siteId: seeded.siteIds[index]!,
          versionNumber: 2,
          createdByUserId: seeded.ownerId,
          createdAt: monthsAgo(reference, 1),
        },
      });
      for (const [itemIndex, label] of labels.entries()) {
        await tx.inspectionTemplateItem.create({
          data: {
            id: fixtureId(`template-item:${site.siteCode}:2:${itemIndex}`),
            templateId: nextTemplateId,
            itemLabel: label,
            expectedStandard: "The area meets the updated site cleaning standard.",
            sortOrder: itemIndex + 1,
          },
        });
      }
      await audit(tx, seeded.businessId, seeded.ownerId, "InspectionTemplate", nextTemplateId, "INSPECTION_TEMPLATE_VERSION_CREATED", monthsAgo(reference, 1), { versionNumber: 2 });
    }
  }
}

async function createPublicReports(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const statuses = ["RECEIVED", "IN_PROGRESS", "RESOLVED", "DISMISSED_INVALID"] as const;
  for (let index = 0; index < seeded.fixture.publicReports; index += 1) {
    const siteIndex = index % seeded.fixture.activeSites;
    const qr = await tx.qRLabel.findFirst({ where: { siteId: seeded.siteIds[siteIndex]!, labelStatus: "ACTIVE" }, select: { id: true } });
    const report = PUBLIC_REPORTS[index % PUBLIC_REPORTS.length]!;
    const status = statuses[index % statuses.length]!;
    const submittedAt = new Date(reference.getTime() - (index % 60) * 86_400_000);
    const named = index % 2 === 0;
    const reportId = fixtureId(`public-report:${seeded.fixture.key}:${index}`);
    await tx.publicReport.create({
      data: {
        id: reportId,
        businessId: seeded.businessId,
        siteId: seeded.siteIds[siteIndex]!,
        qrLabelId: qr?.id ?? null,
        reportType: report[0],
        description: report[1],
        locationDetail: "Main entrance",
        reporterName: named ? PUBLIC_REPORTERS[index % PUBLIC_REPORTERS.length]! : null,
        reporterEmail: named ? `reporter${index + 1}@example.com` : null,
        status,
        statusChangedAt: submittedAt,
        assignedCleanerId: status === "RECEIVED" ? null : seeded.cleanerIds[index % (seeded.cleanerIds.length - 1)]!,
        supervisorId: seeded.supervisorIds[siteIndex % seeded.supervisorIds.length]!,
        submittedAt,
        resolvedByUserId: status === "RESOLVED" ? seeded.supervisorIds[0]! : null,
        resolvedAt: status === "RESOLVED" ? new Date(submittedAt.getTime() + 86_400_000) : null,
        resolutionNotes: status === "RESOLVED" ? "The reported area was cleaned and checked." : null,
        dismissedByUserId: status === "DISMISSED_INVALID" ? seeded.supervisorIds[0]! : null,
        dismissedAt: status === "DISMISSED_INVALID" ? new Date(submittedAt.getTime() + 3_600_000) : null,
        dismissalReason: status === "DISMISSED_INVALID" ? "Duplicate of an earlier report for the same spill." : null,
      },
    });
    await audit(tx, seeded.businessId, null, "PublicReport", reportId, "PUBLIC_REPORT_SUBMITTED", submittedAt, { status: "RECEIVED" });
    if (status !== "RECEIVED") {
      await audit(tx, seeded.businessId, seeded.supervisorIds[0]!, "PublicReport", reportId, "PUBLIC_REPORT_STATUS_CHANGED", new Date(submittedAt.getTime() + 3_600_000), { status });
    }
  }
}

async function createAttendance(tx: Tx, seeded: SeededBusiness, config: SeedConfig): Promise<void> {
  const assignments = await tx.siteAssignment.findMany({
    where: { assignmentStatus: "ACTIVE", cleaner: { userRoles: { some: { businessId: seeded.businessId } } } },
    select: {
      id: true,
      cleanerUserId: true,
      shiftScheduleId: true,
      startDate: true,
      endDate: true,
      shiftSchedule: { select: { siteId: true, expectedDurationMinutes: true, plannedStartTime: true, recurrenceRule: true, site: { select: { status: true } } } },
    },
  });
  const usable = assignments.filter((assignment) => assignment.shiftSchedule.site.status === "ACTIVE");
  const rows: Prisma.AttendanceCreateManyInput[] = [];
  for (let dayOffset = 90; dayOffset >= 1 && rows.length < seeded.fixture.attendanceTarget; dayOffset -= 1) {
    const day = new Date(config.referenceDate.getTime() - dayOffset * 86_400_000);
    const iso = adelaideDateIso(day);
    const weekday = adelaideParts(day).weekday;
    const dayDate = dateOnly(iso);
    for (const assignment of usable) {
      if (rows.length >= seeded.fixture.attendanceTarget) break;
      if (assignment.startDate > dayDate) continue;
      if (assignment.endDate !== null && assignment.endDate < dayDate) continue;
      const days = (assignment.shiftSchedule.recurrenceRule ?? "").split(",");
      if (!days.includes(weekday)) continue;
      const start = assignment.shiftSchedule.plannedStartTime;
      const hour = start === null ? 7 : start.getUTCHours();
      const minute = start === null ? 0 : start.getUTCMinutes();
      const late = rows.length % 5 === 0 ? 15 : rows.length % 5 === 1 ? -10 : 0;
      const checkedInAt = new Date(adelaideLocalToUtc(iso, hour, minute).getTime() + late * 60_000);
      const duration = assignment.shiftSchedule.expectedDurationMinutes;
      const checkedOutAt = new Date(checkedInAt.getTime() + (duration + ((rows.length % 5) - 2) * 10) * 60_000);
      if (checkedOutAt <= checkedInAt) continue;
      rows.push({
        id: fixtureId(`attendance:${assignment.id}:${iso}`),
        cleanerUserId: assignment.cleanerUserId,
        siteId: assignment.shiftSchedule.siteId,
        siteAssignmentId: assignment.id,
        shiftScheduleId: assignment.shiftScheduleId,
        checkedInAt,
        expectedDurationMinutes: duration,
        expectedFinishAt: new Date(checkedInAt.getTime() + duration * 60_000),
        checkedOutAt,
        recordedDurationMinutes: Math.max(1, Math.round((checkedOutAt.getTime() - checkedInAt.getTime()) / 60000)),
        attendanceStatus: "CHECKED_OUT",
        reminderSentAt: rows.length % 4 === 0 ? checkedOutAt : null,
      });
    }
  }
  for (let offset = 0; offset < rows.length; offset += 200) {
    await tx.attendance.createMany({ data: rows.slice(offset, offset + 200) });
  }
  for (const row of rows.slice(0, 40)) {
    await audit(tx, seeded.businessId, row.cleanerUserId, "Attendance", row.id!, "ATTENDANCE_CHECKED_IN", row.checkedInAt, { attendanceStatus: "CHECKED_IN" });
    await audit(tx, seeded.businessId, row.cleanerUserId, "Attendance", row.id!, "ATTENDANCE_CHECKED_OUT", row.checkedOutAt!, { attendanceStatus: "CHECKED_OUT" });
  }
}

async function createLiveAttendance(tx: Tx, seeded: SeededBusiness, reference: Date, forceNewIds: boolean): Promise<number> {
  const today = adelaideDateIso(reference);
  const weekday = adelaideParts(reference).weekday;
  const assignments = await tx.siteAssignment.findMany({
    where: {
      assignmentStatus: "ACTIVE",
      startDate: { lte: dateOnly(adelaideDateIso(reference)) },
      OR: [{ endDate: null }, { endDate: { gte: dateOnly(adelaideDateIso(reference)) } }],
      cleanerUserId: { in: seeded.cleanerIds.slice(0, seeded.cleanerIds.length - 1) },
      shiftSchedule: { status: "ACTIVE", site: { status: "ACTIVE", businessId: seeded.businessId } },
    },
    select: {
      id: true,
      cleanerUserId: true,
      shiftScheduleId: true,
      shiftSchedule: { select: { siteId: true, expectedDurationMinutes: true, recurrenceRule: true } },
    },
  });
  const chosen: typeof assignments = [];
  for (const assignment of assignments) {
    if (chosen.some((item) => item.cleanerUserId === assignment.cleanerUserId)) continue;
    const days = (assignment.shiftSchedule.recurrenceRule ?? "").split(",");
    if (!days.includes(weekday)) continue;
    chosen.push(assignment);
    if (chosen.length === 2) break;
  }
  let created = 0;
  for (const [index, assignment] of chosen.entries()) {
    const open = await tx.attendance.findFirst({ where: { cleanerUserId: assignment.cleanerUserId, attendanceStatus: "CHECKED_IN" }, select: { id: true } });
    if (open !== null) continue;
    const duration = assignment.shiftSchedule.expectedDurationMinutes;
    const checkedInAt = index === 0
      ? new Date(reference.getTime() - 30 * 60_000)
      : new Date(reference.getTime() - (duration - 10) * 60_000);
    await tx.attendance.create({
      data: {
        id: forceNewIds ? fixtureId(`attendance-live:${assignment.id}:${reference.toISOString()}`) : fixtureId(`attendance-live:${assignment.id}:${today}`),
        cleanerUserId: assignment.cleanerUserId,
        siteId: assignment.shiftSchedule.siteId,
        siteAssignmentId: assignment.id,
        shiftScheduleId: assignment.shiftScheduleId,
        checkedInAt,
        expectedDurationMinutes: duration,
        expectedFinishAt: new Date(checkedInAt.getTime() + duration * 60_000),
        attendanceStatus: "CHECKED_IN",
        reminderSentAt: index === 1 ? reference : null,
      },
    });
    created += 1;
  }
  return created;
}

async function createMessages(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const pairs: Array<[string, string]> = [
    ...seeded.supervisorIds.map((supervisorId) => [seeded.ownerId, supervisorId] as [string, string]),
    [seeded.ownerId, seeded.receptionistId],
    ...seeded.supervisorIds.map((supervisorId) => [seeded.receptionistId, supervisorId] as [string, string]),
    ...seeded.cleanerIds.slice(0, Math.max(0, seeded.fixture.conversations - seeded.supervisorIds.length * 2 - 1)).map((cleanerId, index) => (
      [seeded.supervisorIds[index % seeded.supervisorIds.length]!, cleanerId] as [string, string]
    )),
  ];
  const targetMessages = seeded.fixture.key === "afc" ? 150 : seeded.fixture.key === "ssc" ? 250 : 350;
  let messageCount = 0;
  for (let index = 0; index < seeded.fixture.conversations; index += 1) {
    const pair = pairs[index % pairs.length]!;
    const extra = index % 5 === 0 ? seeded.cleanerIds[(index + 1) % (seeded.cleanerIds.length - 1)]! : null;
    const members = extra === null || extra === pair[0] || extra === pair[1] ? [...pair] : [...pair, extra];
    const key = createHash("sha256").update(members.map((id) => id.toLowerCase()).sort().join(":")).digest("hex");
    const existing = await tx.conversation.findFirst({ where: { businessId: seeded.businessId, participantSetKey: key }, select: { id: true } });
    if (existing !== null) continue;
    const conversationId = fixtureId(`conversation:${seeded.fixture.key}:${index}`);
    await tx.conversation.create({
      data: {
        id: conversationId,
        businessId: seeded.businessId,
        participantSetKey: key,
        participants: {
          create: members.map((userId, memberIndex) => ({
            id: fixtureId(`participant:${conversationId}:${userId}`),
            userId,
            isInitiator: memberIndex === 0,
            historyHiddenAt: index === 1 ? reference : null,
          })),
        },
      },
    });
    const perConversation = Math.ceil(targetMessages / seeded.fixture.conversations);
    let lastAt = reference;
    for (let messageIndex = 0; messageIndex < perConversation && messageCount < targetMessages; messageIndex += 1) {
      const sender = members[messageIndex % members.length]!;
      const createdAt = new Date(reference.getTime() - (targetMessages - messageCount) * 3_600_000);
      lastAt = createdAt;
      const messageId = fixtureId(`message:${conversationId}:${messageIndex}`);
      await tx.message.create({
        data: {
          id: messageId,
          conversationId,
          senderUserId: sender,
          messageText: MESSAGE_LINES[messageIndex % MESSAGE_LINES.length]!,
          createdAt,
          editedAt: messageIndex === 2 ? new Date(createdAt.getTime() + 600_000) : null,
          deletedAt: messageIndex === 3 ? new Date(createdAt.getTime() + 1_200_000) : null,
        },
      });
      if (messageIndex % 2 === 0) {
        const reader = members.find((id) => id !== sender);
        if (reader !== undefined) {
          await tx.messageRead.create({
            data: { id: fixtureId(`read:${messageId}:${reader}`), messageId, userId: reader, seenAt: new Date(createdAt.getTime() + 300_000) },
          });
        }
      }
      messageCount += 1;
    }
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: lastAt, hasUnseenMessage: true },
    });
  }
}

async function createNotifications(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const types = await tx.notificationType.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true } });
  if (types.length === 0) return;
  const recipients = [seeded.ownerId, seeded.receptionistId, ...seeded.supervisorIds, ...seeded.cleanerIds.slice(0, 4)];
  const count = seeded.fixture.key === "afc" ? 100 : seeded.fixture.key === "ssc" ? 140 : 160;
  for (let index = 0; index < count; index += 1) {
    const type = types[index % types.length]!;
    const notificationId = fixtureId(`notification:${seeded.fixture.key}:${index}`);
    await tx.notification.create({
      data: {
        id: notificationId,
        businessId: seeded.businessId,
        notificationTypeId: type.id,
        recipientUserId: recipients[index % recipients.length]!,
        title: type.name,
        message: `${type.name} for development testing.`,
        readAt: index % 3 === 0 ? reference : null,
        createdAt: new Date(reference.getTime() - (index % 30) * 86_400_000),
      },
    });
    await tx.notificationDelivery.create({
      data: {
        id: fixtureId(`delivery:${notificationId}`),
        notificationId,
        channel: "IN_APP",
        deliveryStatus: "ACCEPTED",
        attemptCount: 1,
        sentAt: reference,
      },
    });
  }
}

async function createInvitations(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const statuses = ["PENDING", "ACCEPTED", "EXPIRED", "REVOKED"] as const;
  for (let index = 0; index < 8; index += 1) {
    const status = statuses[index % statuses.length]!;
    const token = createAccountToken();
    await tx.invitation.create({
      data: {
        id: fixtureId(`invitation:${seeded.fixture.key}:${index}`),
        businessId: seeded.businessId,
        invitedEmail: `invited${seeded.fixture.key}${index + 1}@example.com`,
        invitedRole: index % 2 === 0 ? "CLEANER" : "SUPERVISOR",
        invitedByUserId: index % 3 === 0 ? seeded.receptionistId : seeded.ownerId,
        tokenHash: hashAccountToken(token),
        status,
        expiresAt: status === "EXPIRED" ? new Date(reference.getTime() - 86_400_000) : new Date(reference.getTime() + 7 * 86_400_000),
        acceptedAt: status === "ACCEPTED" ? reference : null,
        revokedAt: status === "REVOKED" ? reference : null,
      },
    });
  }
}

async function createOutbox(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const events = ["MESSAGE_SENT", "SUPPLY_REQUEST_APPROVED", "PUBLIC_REPORT_SUBMITTED", "EQUIPMENT_FAULT_REPORTED"];
  for (const [index, eventType] of events.entries()) {
    await tx.outboxEvent.create({
      data: {
        id: fixtureId(`outbox:${seeded.fixture.key}:${index}`),
        businessId: seeded.businessId,
        eventType,
        entityType: "SeedFixture",
        entityId: seeded.businessId,
        payload: { seed: true, eventType },
        status: "PUBLISHED",
        attemptCount: 1,
        deduplicationKey: `mock-seed:${seeded.fixture.key}:${eventType}`,
        publishedAt: reference,
      },
    });
  }
}

async function createAttachments(tx: Tx, seeded: SeededBusiness, reference: Date): Promise<void> {
  const logo = await storeFixtureImage(attachmentKey(seeded.businessId, "logo"), seeded.fixture.tradingName, "#d1fae5");
  if (logo !== null) {
    const logoId = fixtureId(`attachment:${seeded.fixture.key}:logo`);
    await tx.attachment.create({
      data: {
        id: logoId,
        businessId: seeded.businessId,
        entityType: "Business",
        entityId: seeded.businessId,
        storageKey: logo.storageKey,
        mimeType: logo.mimeType,
        fileSizeBytes: logo.fileSizeBytes,
        thumbnailStorageKey: logo.thumbnailStorageKey,
        thumbnailMimeType: logo.mimeType,
        status: "AVAILABLE",
        uploadedByUserId: seeded.ownerId,
        uploadedAt: reference,
      },
    });
    await tx.business.update({ where: { id: seeded.businessId }, data: { logoFileId: logoId } });
  }
  const photo = await storeFixtureImage(attachmentKey(seeded.businessId, "spill"), "Mock coffee spill", "#fde68a");
  if (photo === null) return;
  const reportId = fixtureId(`public-report:${seeded.fixture.key}:0`);
  await tx.attachment.create({
    data: {
      id: fixtureId(`attachment:${seeded.fixture.key}:report`),
      businessId: seeded.businessId,
      entityType: "PublicReport",
      entityId: reportId,
      storageKey: photo.storageKey,
      mimeType: photo.mimeType,
      fileSizeBytes: photo.fileSizeBytes,
      thumbnailStorageKey: photo.thumbnailStorageKey,
      thumbnailMimeType: photo.mimeType,
      status: "AVAILABLE",
      uploadedAt: reference,
    },
  });
}

async function createNegativeAuthFixtures(passwordHash: string, reference: Date): Promise<void> {
  const prisma = getPrismaClient("app_api");
  const disabledId = fixtureId("user:disabled-fixture@example.com");
  const existing = await prisma.user.findUnique({ where: { id: disabledId }, select: { id: true } });
  if (existing !== null) return;
  await prisma.user.create({
    data: {
      id: disabledId,
      name: "Morgan Disabled",
      email: "disabled-fixture@example.com",
      passwordHash,
      accountStatus: "DISABLED",
      disabledAt: reference,
      emailVerifiedAt: monthsAgo(reference, 2),
    },
  });
  await prisma.accountToken.create({
    data: {
      id: fixtureId("token:disabled-reset"),
      userId: disabledId,
      purpose: "PASSWORD_RESET",
      tokenHash: hashAccountToken(createAccountToken()),
      expiresAt: new Date(reference.getTime() - 3_600_000),
    },
  });
}

async function backfillAudits(seeded: SeededBusiness, reference: Date): Promise<void> {
  await withSeedBusinessContext(seeded.businessId, async (tx) => {
    const equipment = await tx.equipment.findMany({ where: { businessId: seeded.businessId }, select: { id: true, createdAt: true } });
    const supplies = await tx.supplyItem.findMany({ where: { businessId: seeded.businessId }, select: { id: true, createdAt: true } });
    const inspections = await tx.inspection.findMany({ where: { site: { businessId: seeded.businessId } }, select: { id: true, submittedAt: true, scannedAt: true } });
    const invitations = await tx.invitation.findMany({ where: { businessId: seeded.businessId }, select: { id: true, createdAt: true, invitedRole: true } });
    const attendance = await tx.attendance.findMany({
      where: { site: { businessId: seeded.businessId }, attendanceStatus: "CHECKED_OUT" },
      select: { id: true, cleanerUserId: true, checkedInAt: true },
      take: 400,
      orderBy: { checkedInAt: "asc" },
    });
    const rows: Prisma.AuditEventCreateManyInput[] = [
      ...equipment.map((row) => ({
        id: fixtureId(`audit:${row.id}:EQUIPMENT_REGISTERED:${row.createdAt.toISOString()}`),
        businessId: seeded.businessId,
        actorUserId: seeded.ownerId,
        entityType: "Equipment",
        entityId: row.id,
        action: "EQUIPMENT_REGISTERED",
        afterData: { registered: true },
        occurredAt: row.createdAt,
      })),
      ...supplies.map((row) => ({
        id: fixtureId(`audit:${row.id}:SUPPLY_ITEM_CREATED:${row.createdAt.toISOString()}`),
        businessId: seeded.businessId,
        actorUserId: seeded.ownerId,
        entityType: "SupplyItem",
        entityId: row.id,
        action: "SUPPLY_ITEM_CREATED",
        afterData: { created: true },
        occurredAt: row.createdAt,
      })),
      ...inspections.map((row) => ({
        id: fixtureId(`audit:${row.id}:INSPECTION_SUBMITTED:${(row.submittedAt ?? row.scannedAt).toISOString()}`),
        businessId: seeded.businessId,
        actorUserId: seeded.supervisorIds[0]!,
        entityType: "Inspection",
        entityId: row.id,
        action: "INSPECTION_SUBMITTED",
        afterData: { submitted: row.submittedAt !== null },
        occurredAt: row.submittedAt ?? row.scannedAt,
      })),
      ...invitations.map((row) => ({
        id: fixtureId(`audit:${row.id}:INVITATION_CREATED:${row.createdAt.toISOString()}`),
        businessId: seeded.businessId,
        actorUserId: seeded.ownerId,
        entityType: "Invitation",
        entityId: row.id,
        action: row.invitedRole === "SUPERVISOR" ? "SUPERVISOR_INVITED" : "CLEANER_INVITED",
        afterData: { invitedRole: row.invitedRole },
        occurredAt: row.createdAt,
      })),
      ...attendance.map((row) => ({
        id: fixtureId(`audit:${row.id}:ATTENDANCE_CHECKED_IN:${row.checkedInAt.toISOString()}`),
        businessId: seeded.businessId,
        actorUserId: row.cleanerUserId,
        entityType: "Attendance",
        entityId: row.id,
        action: "ATTENDANCE_CHECKED_IN",
        afterData: { attendanceStatus: "CHECKED_IN" },
        occurredAt: row.checkedInAt,
      })),
    ];
    for (let offset = 0; offset < rows.length; offset += 200) {
      await tx.auditEvent.createMany({ data: rows.slice(offset, offset + 200), skipDuplicates: true });
    }
    void reference;
  });
}

async function allocateEmail(preferred: string, expectedId: string, changes: EmailChange[]): Promise<string> {
  const prisma = getPrismaClient("app_api");
  const existing = await prisma.user.findFirst({
    where: { email: { equals: preferred, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing === null || existing.id === expectedId) return preferred;
  const [local, domain] = preferred.split("@");
  for (let suffix = 100; suffix < 200; suffix += 1) {
    const candidate = `${local}-seed${suffix}@${domain}`;
    const taken = await prisma.user.findFirst({ where: { email: { equals: candidate, mode: "insensitive" } }, select: { id: true } });
    if (taken === null) {
      changes.push({ requested: preferred, allocated: candidate });
      return candidate;
    }
  }
  throw new Error(`No available email remained for ${preferred}.`);
}

async function audit(
  tx: Tx,
  businessId: string,
  actorUserId: string | null,
  entityType: string,
  entityId: string,
  action: string,
  occurredAt: Date,
  afterData: Prisma.InputJsonValue,
): Promise<void> {
  await tx.auditEvent.create({
    data: {
      id: fixtureId(`audit:${entityId}:${action}:${occurredAt.toISOString()}`),
      businessId,
      actorUserId,
      entityType,
      entityId,
      action,
      afterData,
      occurredAt,
    },
  });
}

function writeOutputs(config: SeedConfig, seeded: SeededBusiness[], emailChanges: EmailChange[]): void {
  mkdirSync(config.outputDir, { recursive: true });
  const accounts = seeded.flatMap((business) => [
    { business: business.fixture.tradingName, role: "Owner", name: business.fixture.owner.name, email: business.fixture.owner.email, plan: business.fixture.plan },
    { business: business.fixture.tradingName, role: "Receptionist", name: business.fixture.receptionist.name, email: business.fixture.receptionist.email, plan: business.fixture.plan },
    ...business.fixture.supervisors.map((supervisor) => ({ business: business.fixture.tradingName, role: "Supervisor", name: supervisor.name, email: supervisor.email, plan: business.fixture.plan })),
    ...business.cleanerIds.map((_, index) => ({
      business: business.fixture.tradingName,
      role: "Cleaner",
      name: CLEANER_NAMES[business.fixture.cleanerStart + index - 3] ?? "",
      email: cleanerEmail(business.fixture.cleanerStart + index),
      plan: business.fixture.plan,
    })),
  ]);
  writeFileSync(join(config.outputDir, "mock-data-manifest.json"), JSON.stringify({
    seed: "cleanprof-mock-seed-v1",
    referenceDate: config.referenceDate.toISOString(),
    businesses: seeded.map((business) => ({ key: business.fixture.key, businessId: business.businessId, ownerId: business.ownerId })),
    emailChanges,
    qrSites: seeded.flatMap((business) => business.qrTokens.map((item) => ({ business: business.fixture.tradingName, siteCode: item.siteCode }))),
  }, null, 2));
  writeFileSync(join(config.outputDir, "mock-qr-tokens.json"), JSON.stringify({
    note: "Development-only public QR tokens for local check-in testing. Do not commit.",
    labels: seeded.flatMap((business) => business.qrTokens.map((item) => ({ business: business.fixture.tradingName, ...item }))),
  }, null, 2));
  writeFileSync(join(config.outputDir, "mock-user-accounts.csv"), [
    "business,role,name,email,plan",
    ...accounts.map((account) => `${account.business},${account.role},${account.name},${account.email},${account.plan}`),
  ].join("\n"));
  writeFileSync(join(config.outputDir, "mock-data-summary.md"), [
    "# Mock data login reference",
    "",
    "Development only. The password for every newly seeded primary account is `password`.",
    "",
    ...seeded.map((business) => `- ${business.fixture.tradingName}: ${business.fixture.owner.email}, ${business.fixture.receptionist.email}, ${business.fixture.supervisors[0]?.email}, ${cleanerEmail(business.fixture.cleanerStart)}`),
    "",
    "Existing accounts such as owner@example.com were not changed.",
  ].join("\n"));
}
