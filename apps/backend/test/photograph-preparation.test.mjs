import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of [
  "APP_ENV",
  "ATTACHMENT_MAX_BYTES",
  "IMAGE_MAX_DECODED_PIXELS",
  "INVITATION_LIFETIME_SECONDS",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS",
  "PASSWORD_RESET_LIFETIME_SECONDS",
  "PHOTO_MAX_ATTACHMENTS",
  "IMAGE_OUTPUT_MAX_EDGE_PX",
  "IMAGE_OUTPUT_WEBP_QUALITY_PERCENT",
  "IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT",
  "UPLOAD_AUTHORISATION_SECONDS",
  "DOWNLOAD_AUTHORISATION_SECONDS",
  "STRIPE_SECRET_KEY",
  "STRIPE_PRICE_BASIC",
  "STRIPE_PRICE_BUSINESS",
  "STRIPE_PRICE_PROFESSIONAL",
  "STRIPE_PORTAL_CONFIGURATION_ID",
]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}
process.env.APP_ENV = "development";

const { buildApp } = await import("../dist/app.js");
const { acceptDecodedImage } = await import("../dist/photograph-preparation.js");

describe("photograph preparation", () => {
  it("publishes preparation numbers and rejects an oversized decoded image", async () => {
    assert.equal(acceptDecodedImage(6000, 4000, 24_000_000).outcome, "accepted");
    assert.equal(acceptDecodedImage(6001, 4000, 24_000_000).error, "pixels");
    assert.equal(acceptDecodedImage(0, 1, 24_000_000).error, "pixels");
    const app = await buildApp();
    const limits = await app.inject({ method: "GET", url: "/media/preparation" });
    assert.equal(limits.statusCode, 200);
    const published = limits.json();
    assert.deepEqual(Object.keys(published).sort(), [
      "attachmentMaxBytes",
      "imageOutputMaxEdgePx",
      "imageOutputWebpQualityPercent",
      "imageOutputWebpRetryQualityPercent",
      "photoMaxAttachments",
      "photographFormats",
    ]);
    assert.equal(published.imageOutputMaxEdgePx, Number(fileValues.IMAGE_OUTPUT_MAX_EDGE_PX));
    assert.equal(published.imageOutputWebpQualityPercent, Number(fileValues.IMAGE_OUTPUT_WEBP_QUALITY_PERCENT));
    assert.equal(published.imageOutputWebpRetryQualityPercent, Number(fileValues.IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT));
    assert.equal(published.attachmentMaxBytes, Number(fileValues.ATTACHMENT_MAX_BYTES));
    assert.deepEqual(published.photographFormats, ["jpeg", "png", "webp"]);
    const accepted = await app.inject({
      method: "POST", url: "/media/decoded-size", headers: { "content-type": "application/json" },
      payload: { width: 6000, height: 4000 },
    });
    assert.equal(accepted.statusCode, 200);
    assert.deepEqual(Object.keys(accepted.json()), ["outcome"]);
    assert.equal(accepted.json().outcome, "accepted");
    const rejected = await app.inject({
      method: "POST", url: "/media/decoded-size", headers: { "content-type": "application/json" },
      payload: { width: 6001, height: 4000 },
    });
    assert.equal(rejected.statusCode, 422);
    assert.deepEqual(rejected.json(), { error: "pixels" });
    const text = await app.inject({
      method: "POST", url: "/media/decoded-size", headers: { "content-type": "application/json" },
      payload: { width: "6000", height: 4000 },
    });
    assert.equal(text.statusCode, 422);
    await app.close();
  });
});

function readEnvFile(filePath) {
  const values = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
