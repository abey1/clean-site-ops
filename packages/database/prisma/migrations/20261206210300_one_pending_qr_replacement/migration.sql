-- One PENDING site QR replacement per site. No columns are removed.

DO $conflicts$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public."QRReplacement"
    WHERE "replacementStatus" = 'PENDING'
    GROUP BY "siteId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'a site already has more than one PENDING QR replacement; no rows were changed';
  END IF;
END
$conflicts$;

CREATE UNIQUE INDEX "QRReplacement_one_pending_per_site_idx"
  ON public."QRReplacement" ("siteId")
  WHERE "replacementStatus" = 'PENDING';
