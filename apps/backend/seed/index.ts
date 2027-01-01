import { closePrismaClients, getPrismaClient } from "@cleaning-platform/database";

import { loadRootEnv, readSeedConfig } from "./config.js";
import { refreshLiveAttendance, runSeed } from "./run-seed.js";
import { assertSafeDevelopmentTarget } from "./safety.js";
import { validateSeed } from "./validation.js";
import { BUSINESSES } from "./fixtures/businesses.js";
import { SITES } from "./fixtures/locations.js";

async function main(): Promise<void> {
  loadRootEnv();
  const config = readSeedConfig(process.argv.slice(2));
  const target = await assertSafeDevelopmentTarget();
  console.log(`Seed target confirmed: ${target.database} as ${target.role}.`);

  if (config.mode === "dry-run") {
    const prisma = getPrismaClient("app_api");
    const existingUsers = await prisma.user.count();
    console.log(JSON.stringify({
      mode: "dry-run",
      businesses: BUSINESSES.length,
      sites: SITES.length,
      primaryAccounts: BUSINESSES.reduce((total, business) => total + 2 + business.supervisors.length + business.cleanerCount, 0),
      existingUsers,
      referenceDate: config.referenceDate.toISOString(),
    }, null, 2));
    await closePrismaClients();
    return;
  }

  if (config.mode === "validate") {
    const report = await validateSeed();
    for (const check of report.checks) {
      console.log(`${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`);
    }
    console.log(JSON.stringify(report.coverage, null, 2));
    await closePrismaClients();
    if (!report.ok) process.exitCode = 1;
    return;
  }

  if (config.mode === "live-attendance") {
    const refreshed = await refreshLiveAttendance(config);
    console.log(`Refreshed live attendance sessions: ${refreshed}.`);
    return;
  }

  await runSeed(config);
  const report = await validateSeed();
  for (const check of report.checks) {
    console.log(`${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`);
  }
  console.log(JSON.stringify(report.coverage, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main().catch(async (error: unknown) => {
  const message = error instanceof Error ? error.message : "Seed failed.";
  console.error(message);
  await closePrismaClients();
  process.exitCode = 1;
});
