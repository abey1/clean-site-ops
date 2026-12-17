-- Site QR codes stay visible so they can be printed again.
-- Older rows have no saved code. New and replacement codes fill this column.
ALTER TABLE "QRLabel" ADD COLUMN "publicToken" VARCHAR(128);

CREATE UNIQUE INDEX "QRLabel_publicToken_key" ON "QRLabel"("publicToken");
