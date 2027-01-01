import { closePrismaClients, getPrismaClient } from "@cleaning-platform/database";

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { signIn } from "../src/sign-in.js";
import { listSites } from "../src/list-sites.js";
import { openPublicSite } from "../src/open-public-site.js";
import { loadRootEnv } from "./config.js";
import { BUSINESSES } from "./fixtures/businesses.js";
import { fixtureId } from "./ids.js";
import { assertSafeDevelopmentTarget } from "./safety.js";

const accounts = [
  { email: "owner3@example.com", role: "Owner", business: "Adelaide Fresh Cleaning" },
  { email: "receptionist3@example.com", role: "Receptionist", business: "Adelaide Fresh Cleaning" },
  { email: "supervisor3@example.com", role: "Supervisor", business: "Adelaide Fresh Cleaning" },
  { email: "cleaner3@example.com", role: "Cleaner", business: "Adelaide Fresh Cleaning" },
  { email: "owner4@example.com", role: "Owner", business: "Southern Sparkle" },
  { email: "receptionist4@example.com", role: "Receptionist", business: "Southern Sparkle" },
  { email: "supervisor6@example.com", role: "Supervisor", business: "Southern Sparkle" },
  { email: "cleaner18@example.com", role: "Cleaner", business: "Southern Sparkle" },
  { email: "owner5@example.com", role: "Owner", business: "Horizon Facility Cleaning" },
  { email: "receptionist5@example.com", role: "Receptionist", business: "Horizon Facility Cleaning" },
  { email: "supervisor11@example.com", role: "Supervisor", business: "Horizon Facility Cleaning" },
  { email: "cleaner43@example.com", role: "Cleaner", business: "Horizon Facility Cleaning" },
];

loadRootEnv();
await assertSafeDevelopmentTarget();
const prisma = getPrismaClient("app_api");
const beforeUsers = await prisma.user.count();

const results: Array<Record<string, string | boolean>> = [];
for (const account of accounts) {
  const signedIn = await signIn({ email: account.email, password: "password" });
  const ok = "outcome" in signedIn && signedIn.outcome === "signed-in" && signedIn.role === account.role && signedIn.businessName === account.business;
  results.push({ email: account.email, ok, detail: "error" in signedIn ? signedIn.error : signedIn.outcome === "signed-in" ? `${signedIn.role} ${signedIn.businessName}` : signedIn.outcome });
  if (ok && signedIn.outcome === "signed-in" && account.role !== "Cleaner") {
    const sites = await listSites({ sessionId: signedIn.sessionId, membershipId: signedIn.membershipId });
    const listed = "outcome" in sites && sites.outcome === "listed" ? sites.sites : [];
    const foreign = listed.filter((site) => !site.siteCode.startsWith(account.business.startsWith("Adelaide") ? "AFC" : account.business.startsWith("Southern") ? "SSC" : "HFC"));
    results.push({ email: account.email, ok: foreign.length === 0 && listed.length > 0, detail: `${listed.length} sites, ${foreign.length} foreign` });
  }
}

const disabled = await signIn({ email: "disabled-fixture@example.com", password: "password" });
results.push({ email: "disabled-fixture@example.com", ok: "error" in disabled, detail: "error" in disabled ? disabled.error : disabled.outcome });

const http = await fetch("http://127.0.0.1:3001/sign-in", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "owner3@example.com", password: "password" }),
});
const httpBody = await http.json() as { outcome?: string; role?: string };
results.push({ email: "http owner3", ok: http.ok && httpBody.outcome === "signed-in" && httpBody.role === "Owner", detail: `${http.status} ${httpBody.outcome ?? "none"}` });

const preserved = await prisma.user.count({
  where: { email: { in: ["cleaner@example.com", "cleaner2@example.com", "receptionist@example.com", "supervisor@example.com", "bruckabey@gmail.com", "abeydellelegn@gmail.com"] } },
});
results.push({ email: "preserved", ok: preserved === 6, detail: String(preserved) });
results.push({ email: "user-count", ok: beforeUsers === 113, detail: String(beforeUsers) });

const afc = fixtureId("business:afc");
const sscSite = fixtureId("site:SSC-001");
const tokens = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../seed-output/mock-qr-tokens.json"), "utf8")) as {
  labels: Array<{ siteCode: string; token: string }>;
};
let qrOk = 0;
for (const label of tokens.labels) {
  const opened = await openPublicSite({ token: label.token });
  if ("outcome" in opened && opened.outcome === "open") qrOk += 1;
}
results.push({ email: "qr-public-open", ok: qrOk === tokens.labels.length && qrOk === 30, detail: `${qrOk}/${tokens.labels.length}` });

const isolated = await prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT set_config('app.business_id', ${afc}, true)`;
  return tx.site.findUnique({ where: { id: sscSite }, select: { id: true } });
});
results.push({ email: "rls-cross-tenant", ok: isolated === null, detail: isolated === null ? "hidden" : "visible" });

for (const result of results) {
  console.log(`${result.ok ? "PASS" : "FAIL"} ${result.email}: ${result.detail}`);
}
await closePrismaClients();
if (results.some((result) => result.ok !== true)) process.exitCode = 1;
void BUSINESSES;
