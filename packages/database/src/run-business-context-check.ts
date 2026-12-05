import { verifiedBusinessId, withBusinessContext } from "./business-context.js";
import { getPrismaClient } from "./client.js";

const businessA = process.env.RLS_BUSINESS_A ?? "";
const businessB = process.env.RLS_BUSINESS_B ?? "";

function fail(message: string): never {
  console.error(`FAIL  ${message}`);
  process.exit(1);
}

function pass(message: string): void {
  console.log(`PASS  ${message}`);
}

function assertThrows(label: string, value: string): void {
  try {
    verifiedBusinessId(value);
    fail(label);
  } catch {
    pass(label);
  }
}

async function notesFor(businessId: string): Promise<string[]> {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const rows = await tx.$queryRaw<Array<{ note: string }>>`
      SELECT note
      FROM public.rls_test_record
      ORDER BY note
    `;
    return rows.map((row) => row.note);
  });
}

async function main(): Promise<void> {
  assertThrows("verifiedBusinessId rejects an empty value", "");
  assertThrows("verifiedBusinessId rejects text that is not a UUID", "business-a");
  assertThrows(
    "verifiedBusinessId rejects a nil UUID",
    "00000000-0000-0000-0000-000000000000",
  );

  const notesA = await notesFor(businessA);
  if (notesA.includes("alpha") && !notesA.includes("beta")) {
    pass("Prisma context for business A reads only business A");
  } else {
    fail(`Prisma context for business A reads only business A: ${notesA.join(",")}`);
  }

  const notesB = await notesFor(businessB);
  if (notesB.includes("beta") && !notesB.includes("alpha")) {
    pass("Prisma context for business B reads only business B");
  } else {
    fail(`Prisma context for business B reads only business B: ${notesB.join(",")}`);
  }

  const prisma = getPrismaClient();
  const leaked = await prisma.$queryRaw<Array<{ note: string }>>`
    SELECT note FROM public.rls_test_record ORDER BY note
  `;
  if (leaked.length === 0) {
    pass("a pooled connection does not keep the previous business context");
  } else {
    fail(`a pooled connection does not keep the previous business context: ${leaked.length}`);
  }

  try {
    await withBusinessContext(verifiedBusinessId(businessA), async () => {
      throw new Error("roll back");
    });
    fail("a failed business transaction rolls back");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message !== "roll back") {
      fail(`a failed business transaction rolls back: ${message}`);
    }
  }

  const afterRollback = await prisma.$queryRaw<Array<{ note: string }>>`
    SELECT note FROM public.rls_test_record
  `;
  if (afterRollback.length === 0) {
    pass("a rolled-back transaction does not leave a business context");
  } else {
    fail("a rolled-back transaction does not leave a business context");
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown error";
  fail(message);
});
