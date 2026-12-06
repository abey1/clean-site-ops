-- Approved schema changes from schema.prisma, plus the constraints Prisma cannot express.
-- AccountToken has no businessId and does not receive business row-level security.
-- Conflicting rows stop this migration. None are rewritten.

DO $conflicts$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public."User"
    GROUP BY lower(email)
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'case-insensitive duplicate User.email rows exist; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."Subscription"
    WHERE status NOT IN ('incomplete', 'active', 'past_due', 'canceled', 'unpaid')
  ) THEN
    RAISE EXCEPTION 'Subscription.status has a value outside the approved set; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."QRLabel"
    GROUP BY "tokenHash"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'duplicate QRLabel.tokenHash rows exist; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."QRLabel"
    WHERE "labelStatus" = 'ACTIVE'
    GROUP BY "siteId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'a site has more than one ACTIVE QRLabel; no rows were changed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."QRReplacement" AS replacement
    JOIN public."QRLabel" AS label ON label.id = replacement."newQRLabelId"
    WHERE replacement."newQRLabelId" IS NOT NULL
      AND label."siteId" <> replacement."siteId"
  ) THEN
    RAISE EXCEPTION 'a QR replacement points at a label on another site; no rows were changed';
  END IF;
END
$conflicts$;

-- CreateEnum
CREATE TYPE "AccountTokenPurpose" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');

-- DropIndex
DROP INDEX "Attachment_status_idx";

-- DropIndex
DROP INDEX "QRLabel_tokenHash_idx";

-- AlterTable
ALTER TABLE "UserRole" ADD COLUMN "deactivatedAt" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "AccountToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" "AccountTokenPurpose" NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountToken_tokenHash_key" ON "AccountToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AccountToken_expiresAt_idx" ON "AccountToken"("expiresAt");

-- CreateIndex
CREATE INDEX "AccountToken_userId_purpose_idx" ON "AccountToken"("userId", "purpose");

-- CreateIndex
CREATE INDEX "Attachment_status_createdAt_idx" ON "Attachment"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QRLabel_tokenHash_key" ON "QRLabel"("tokenHash");

-- AddForeignKey
ALTER TABLE "AccountToken" ADD CONSTRAINT "AccountToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- One unused, unrevoked token per user and purpose. A used token must not block the next one.
CREATE UNIQUE INDEX "AccountToken_one_live_purpose_idx"
  ON public."AccountToken" ("userId", purpose)
  WHERE "usedAt" IS NULL AND "revokedAt" IS NULL;

-- One logical active site identity. Retired hashes stay unique through QRLabel_tokenHash_key.
CREATE UNIQUE INDEX "QRLabel_one_active_site_idx"
  ON public."QRLabel" ("siteId")
  WHERE "labelStatus" = 'ACTIVE';

CREATE UNIQUE INDEX "User_email_lower_key"
  ON public."User" (lower(email));

ALTER TABLE public."UserRole"
  ADD CONSTRAINT "UserRole_owner_active_check"
  CHECK (role <> 'BUSINESS_OWNER' OR "deactivatedAt" IS NULL);

ALTER TABLE public."Subscription"
  ADD CONSTRAINT "Subscription_status_check"
  CHECK (status IN ('incomplete', 'active', 'past_due', 'canceled', 'unpaid'));

ALTER TABLE public."QRReplacement"
  ADD CONSTRAINT "QRReplacement_new_label_same_site_fkey"
  FOREIGN KEY ("newQRLabelId", "siteId")
  REFERENCES public."QRLabel" (id, "siteId")
  ON DELETE RESTRICT
  ON UPDATE NO ACTION;

-- Default privileges would give runtime roles broad access. AccountToken is not business-scoped.
REVOKE ALL ON TABLE public."AccountToken" FROM PUBLIC, app_public_report, app_reporting, app_worker;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."AccountToken" FROM app_api;
GRANT SELECT, INSERT ON TABLE public."AccountToken" TO app_api;
GRANT UPDATE ("usedAt", "revokedAt") ON TABLE public."AccountToken" TO app_api;

CREATE OR REPLACE FUNCTION public.delete_expired_account_tokens()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public."AccountToken"
  WHERE "expiresAt" < pg_catalog.now()
    AND ("usedAt" IS NOT NULL OR "revokedAt" IS NOT NULL);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_expired_account_tokens() FROM PUBLIC, app_api, app_reporting, app_public_report, app_worker;
GRANT EXECUTE ON FUNCTION public.delete_expired_account_tokens() TO app_worker;

COMMENT ON FUNCTION public.submit_public_report(text, text, text, text, text, text, text) IS
  'Anonymous public report. One ACTIVE logical site QRLabel resolves the business. The caller cannot pass a business id.';
