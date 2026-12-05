-- Row-Level Security helpers. This migration does not create business tables.
-- Connect as app_migrator so the functions are owned by app_owner.
-- Business policies are applied by prisma/rls/business-policies.sql in the
-- migration that creates those tables.

DO $owner$
BEGIN
  IF current_user <> 'app_owner' THEN
    RAISE EXCEPTION
      'RLS infrastructure must run as app_owner. Connect as app_migrator.';
  END IF;
END
$owner$;

CREATE OR REPLACE FUNCTION public.current_business_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  raw text;
BEGIN
  raw := pg_catalog.current_setting('app.business_id', true);
  IF raw IS NULL OR pg_catalog.btrim(raw) = '' THEN
    RETURN NULL;
  END IF;
  IF raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  IF raw::uuid = '00000000-0000-0000-0000-000000000000'::uuid THEN
    RETURN NULL;
  END IF;
  RETURN raw::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.current_business_id() IS
  'Transaction-local app.business_id as uuid. Missing, blank, or invalid values return NULL so policies deny access.';

CREATE OR REPLACE FUNCTION public.apply_business_rls(
  target regclass,
  using_sql text,
  check_sql text,
  force_rls boolean
) RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  qualified text;
BEGIN
  IF using_sql IS NULL OR check_sql IS NULL
     OR using_sql ~ ';' OR check_sql ~ ';' THEN
    RAISE EXCEPTION 'RLS predicate must be a single expression';
  END IF;
  qualified := target::text;
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', qualified);
  IF force_rls THEN
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', qualified);
  ELSE
    EXECUTE format('ALTER TABLE %s NO FORCE ROW LEVEL SECURITY', qualified);
  END IF;
  EXECUTE format('DROP POLICY IF EXISTS business_isolation ON %s', qualified);
  EXECUTE format(
    'CREATE POLICY business_isolation ON %s FOR ALL TO app_api, app_worker, app_reporting, app_owner USING (%s) WITH CHECK (%s)',
    qualified,
    using_sql,
    check_sql
  );
END;
$$;

COMMENT ON FUNCTION public.apply_business_rls(regclass, text, text, boolean) IS
  'Enables business_isolation for the named runtime roles and app_owner. Migration use only.';

CREATE OR REPLACE FUNCTION public.apply_direct_business_rls(target regclass)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  found boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    JOIN pg_catalog.pg_type AS attribute_type ON attribute_type.oid = attribute.atttypid
    WHERE attribute.attrelid = target
      AND attribute.attname = 'businessId'
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute_type.typname = 'uuid'
  ) INTO found;
  IF NOT found THEN
    RAISE EXCEPTION '% has no uuid column businessId', target;
  END IF;
  PERFORM public.apply_business_rls(
    target,
    '"businessId" = public.current_business_id()',
    '"businessId" = public.current_business_id()',
    true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_business_root_rls(target regclass)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  found boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    JOIN pg_catalog.pg_type AS attribute_type ON attribute_type.oid = attribute.atttypid
    WHERE attribute.attrelid = target
      AND attribute.attname = 'id'
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute_type.typname = 'uuid'
  ) INTO found;
  IF NOT found THEN
    RAISE EXCEPTION '% has no uuid primary key id', target;
  END IF;
  PERFORM public.apply_business_rls(
    target,
    '"id" = public.current_business_id()',
    '"id" = public.current_business_id()',
    true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.current_business_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_business_id() TO app_api, app_worker, app_reporting;

REVOKE ALL ON FUNCTION public.apply_business_rls(regclass, text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_direct_business_rls(regclass) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_business_root_rls(regclass) FROM PUBLIC;
