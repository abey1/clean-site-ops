-- A user may store one current profile photograph.
-- The file stays in object storage. These columns hold the pointer and can be replaced or cleared.
ALTER TABLE "User" ADD COLUMN "profilePhotoStorageKey" TEXT;
ALTER TABLE "User" ADD COLUMN "profilePhotoMimeType" VARCHAR(120);
ALTER TABLE "User" ADD COLUMN "profilePhotoUpdatedAt" TIMESTAMPTZ(6);

CREATE UNIQUE INDEX "User_profilePhotoStorageKey_key" ON "User"("profilePhotoStorageKey");
