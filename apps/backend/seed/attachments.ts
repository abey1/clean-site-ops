import { createHash } from "node:crypto";
import sharp from "sharp";

import { openBlobStore } from "../src/blob-store.js";
import { storageIsLocalDevelopment } from "./safety.js";

export type StoredImage = {
  storageKey: string;
  thumbnailStorageKey: string;
  mimeType: "image/webp";
  fileSizeBytes: number;
};

export async function storeFixtureImage(storageKey: string, label: string, colour: string): Promise<StoredImage | null> {
  if (!storageIsLocalDevelopment()) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="${colour}"/><text x="32" y="210" font-size="28" fill="#0f172a">${escapeXml(label)}</text></svg>`;
  const bytes = await sharp(Buffer.from(svg)).webp({ quality: 70 }).toBuffer();
  const thumbnail = await sharp(bytes).resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true }).webp({ quality: 60 }).toBuffer();
  const thumbnailStorageKey = storageKey.replace(/\.webp$/, "-thumb.webp");
  const store = openBlobStore();
  await store.ensureContainer();
  await store.write(storageKey, bytes, "image/webp");
  await store.write(thumbnailStorageKey, thumbnail, "image/webp");
  const readBack = await store.read(storageKey);
  const thumbBack = await store.read(thumbnailStorageKey);
  if (readBack === null || thumbBack === null) return null;
  return { storageKey, thumbnailStorageKey, mimeType: "image/webp", fileSizeBytes: readBack.length };
}

export function attachmentKey(businessId: string, name: string): string {
  const digest = createHash("sha256").update(`${businessId}:${name}`).digest("hex").slice(0, 16);
  return `mock-seed/${businessId}/${digest}.webp`;
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
