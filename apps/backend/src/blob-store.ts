import {
  BlobSASPermissions,
  BlobServiceClient,
  SASProtocol,
  StorageSharedKeyCredential,
  generateBlobSASQueryParameters,
} from "@azure/storage-blob";
import { readStorageSettings, type StorageSettings } from "./settings.js";

export type BlobStore = {
  ensureContainer(): Promise<void>;
  uploadUrl(blobName: string, expiresOn: Date): string;
  downloadUrl(blobName: string, expiresOn: Date): string;
  read(blobName: string): Promise<Buffer | null>;
  write(blobName: string, bytes: Buffer, contentType: string): Promise<void>;
};

/**
 * Private container access for one configured account.
 * The caller supplies the blob name. A browser does not.
 */
export function openBlobStore(env: NodeJS.ProcessEnv = process.env): BlobStore {
  const storage = readStorageSettings(env);
  const accountKey = env["AZURITE_ACCOUNT_KEY"]?.trim() ?? "";
  if (storage === null || accountKey === "") {
    throw new Error("Private storage is not configured.");
  }
  const credential = new StorageSharedKeyCredential(storage.accountName, accountKey);
  const service = new BlobServiceClient(storage.blobEndpoint, credential);
  const container = service.getContainerClient(storage.container);
  return {
    async ensureContainer() {
      await container.createIfNotExists();
      if (storage.blobEndpoint.startsWith("http://")) {
        await service.setProperties({
          cors: [{
            allowedOrigins: "*",
            allowedMethods: "PUT,GET,HEAD,OPTIONS",
            allowedHeaders: "*",
            exposedHeaders: "*",
            maxAgeInSeconds: 3600,
          }],
        });
      }
    },
    uploadUrl(blobName, expiresOn) {
      return signedUrl(storage, credential, blobName, expiresOn, "cw");
    },
    downloadUrl(blobName, expiresOn) {
      return signedUrl(storage, credential, blobName, expiresOn, "r");
    },
    async read(blobName) {
      const blob = container.getBlockBlobClient(blobName);
      if (!(await blob.exists())) {
        return null;
      }
      return blob.downloadToBuffer();
    },
    async write(blobName, bytes, contentType) {
      await container.getBlockBlobClient(blobName).uploadData(bytes, {
        blobHTTPHeaders: { blobContentType: contentType },
      });
    },
  };
}

function signedUrl(
  storage: StorageSettings,
  credential: StorageSharedKeyCredential,
  blobName: string,
  expiresOn: Date,
  permissions: string,
): string {
  const startsOn = new Date(Math.min(Date.now() - 5 * 60 * 1000, expiresOn.getTime() - 60 * 1000));
  const sas = generateBlobSASQueryParameters(
    {
      containerName: storage.container,
      blobName,
      permissions: BlobSASPermissions.parse(permissions),
      startsOn,
      expiresOn,
      protocol: storage.publicBlobEndpoint.startsWith("https://")
        ? SASProtocol.Https
        : SASProtocol.HttpsAndHttp,
    },
    credential,
  ).toString();
  const base = storage.publicBlobEndpoint.replace(/\/$/, "");
  const path = blobName.split("/").map((part) => encodeURIComponent(part)).join("/");
  return `${base}/${encodeURIComponent(storage.container)}/${path}?${sas}`;
}
