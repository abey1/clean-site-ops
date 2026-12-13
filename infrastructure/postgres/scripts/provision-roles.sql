-- Repeatable role provisioning for one PostgreSQL database.
-- Run this with psql as the database administrator whenever roles need to be
-- created or corrected. It is safe to run more than once.
--
-- The script applies database-local grants to current_database(). Role
-- attributes are cluster-wide. Run it once against each application database,
-- including a local test database. Do not put it in docker-entrypoint-initdb.d.
--
-- The Docker bootstrap login is a superuser because the official image
-- requires one to initialize the cluster. Azure Database for PostgreSQL
-- Flexible Server does not give the application a superuser. An Azure
-- administrator with CREATEROLE can run this same file. Event triggers are
-- not used, because Azure does not provide a superuser to create them.
--
-- Business roles (Business Owner, Supervisor, Receptionist, Cleaner) are
-- rows in UserRole. They are not PostgreSQL logins.

\set ON_ERROR_STOP on
\getenv migrator_password POSTGRES_MIGRATOR_PASSWORD
\getenv api_password POSTGRES_API_PASSWORD
\getenv worker_password POSTGRES_WORKER_PASSWORD
\getenv public_report_password POSTGRES_PUBLIC_REPORT_PASSWORD
\getenv reporting_password POSTGRES_REPORTING_PASSWORD

\if :{?migrator_password}
\else
\warn POSTGRES_MIGRATOR_PASSWORD is not set
\quit 1
\endif
\if :{?api_password}
\else
\warn POSTGRES_API_PASSWORD is not set
\quit 1
\endif
\if :{?worker_password}
\else
\warn POSTGRES_WORKER_PASSWORD is not set
\quit 1
\endif
\if :{?public_report_password}
\else
\warn POSTGRES_PUBLIC_REPORT_PASSWORD is not set
\quit 1
\endif
\if :{?reporting_password}
\else
\warn POSTGRES_REPORTING_PASSWORD is not set
\quit 1
\endif

\echo Provisioning database roles

DO $body$
BEGIN
  IF session_user IN (
    'app_owner',
    'app_migrator',
    'app_api',
    'app_worker',
    'app_public_report',
    'app_reporting'
  ) THEN
    RAISE EXCEPTION
      'provision-roles.sql must be run as the database administrator, not as an application role';
  END IF;
END
$body$;

DO $body$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_owner') THEN
    CREATE ROLE app_owner
      NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_migrator') THEN
    CREATE ROLE app_migrator
      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    CREATE ROLE app_api
      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_worker') THEN
    CREATE ROLE app_worker
      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_public_report') THEN
    CREATE ROLE app_public_report
      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_reporting') THEN
    CREATE ROLE app_reporting
      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
  END IF;
END
$body$;

-- Re-apply attributes on every run so drift is corrected.
ALTER ROLE app_owner WITH
  NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
ALTER ROLE app_migrator WITH
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
ALTER ROLE app_api WITH
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
ALTER ROLE app_worker WITH
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
ALTER ROLE app_public_report WITH
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;
ALTER ROLE app_reporting WITH
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT NOREPLICATION;

ALTER ROLE app_migrator PASSWORD :'migrator_password';
ALTER ROLE app_api PASSWORD :'api_password';
ALTER ROLE app_worker PASSWORD :'worker_password';
ALTER ROLE app_public_report PASSWORD :'public_report_password';
ALTER ROLE app_reporting PASSWORD :'reporting_password';

-- Migrations connect as app_migrator and immediately become app_owner,
-- so new tables are owned by the non-login schema owner.
ALTER ROLE app_migrator SET ROLE app_owner;

-- The administrator must be a member of app_owner to set its default
-- privileges when the administrator is not a superuser.
DO $body$
BEGIN
  IF NOT pg_catalog.pg_has_role('app_migrator', 'app_owner', 'member') THEN
    GRANT app_owner TO app_migrator;
  END IF;
  IF session_user <> 'app_migrator'
     AND NOT pg_catalog.pg_has_role(session_user, 'app_owner', 'member') THEN
    GRANT app_owner TO session_user;
  END IF;
END
$body$;

-- Runtime logins must not be able to SET ROLE into the owner, the migrator,
-- each other, or PostgreSQL's built-in privileged roles. Direct membership
-- is revoked. Remaining indirect membership fails the script.
DO $membership$
DECLARE
  runtime text[] := ARRAY['app_api', 'app_worker', 'app_public_report', 'app_reporting'];
  blocked text[] := ARRAY[
    'app_owner',
    'app_migrator',
    'app_api',
    'app_worker',
    'app_public_report',
    'app_reporting',
    'pg_read_all_data',
    'pg_write_all_data',
    'pg_monitor',
    'pg_signal_backend',
    'pg_read_all_settings',
    'pg_read_all_stats',
    'pg_stat_scan_tables',
    'pg_checkpoint',
    'pg_use_reserved_connections',
    'pg_create_subscription',
    'pg_maintain',
    'azure_pg_admin'
  ];
  actor text;
  blocked_role text;
BEGIN
  FOREACH actor IN ARRAY runtime LOOP
    FOREACH blocked_role IN ARRAY blocked LOOP
      IF actor = blocked_role THEN
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = blocked_role)
         AND pg_catalog.pg_has_role(actor, blocked_role, 'member') THEN
        EXECUTE format('REVOKE %I FROM %I', blocked_role, actor);
        IF pg_catalog.pg_has_role(actor, blocked_role, 'member') THEN
          RAISE EXCEPTION
            'runtime role % still reaches % through another role',
            actor, blocked_role;
        END IF;
      END IF;
    END LOOP;
  END LOOP;
END
$membership$;

ALTER ROLE app_owner SET search_path = public;
ALTER ROLE app_migrator SET search_path = public;
ALTER ROLE app_api SET search_path = public;
ALTER ROLE app_worker SET search_path = public;
ALTER ROLE app_public_report SET search_path = public;
ALTER ROLE app_reporting SET search_path = public;

COMMENT ON ROLE app_owner IS
  'Non-login owner of application objects. Not a business role.';
COMMENT ON ROLE app_migrator IS
  'Migration login. Becomes app_owner for the session. Not a business role.';
COMMENT ON ROLE app_api IS
  'API runtime login. DML only. Not a business role.';
COMMENT ON ROLE app_worker IS
  'Worker runtime login. DML only. Not a business role.';
COMMENT ON ROLE app_public_report IS
  'Anonymous public-report login. INSERT on PublicReport only, once that table exists.';
COMMENT ON ROLE app_reporting IS
  'Read-only reporting login. SELECT only.';

\echo Applying database and schema privileges

-- Grants follow the database this session is connected to. That keeps the
-- same file valid for the operational database, a test database, and Azure.
DO $database$
DECLARE
  database_name name := current_database();
BEGIN
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', database_name);
  EXECUTE format(
    'GRANT CONNECT, TEMP ON DATABASE %I TO app_migrator, app_api, app_worker, app_reporting',
    database_name
  );
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_public_report', database_name);
  EXECUTE format('REVOKE TEMP ON DATABASE %I FROM app_public_report', database_name);
END
$database$;

-- PostgreSQL 15+ already withholds CREATE on schema public from PUBLIC.
-- Also withhold USAGE so only named roles can resolve objects in public.
REVOKE CREATE, USAGE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO app_owner;
GRANT USAGE ON SCHEMA public TO app_migrator, app_api, app_worker, app_public_report, app_reporting;

-- Objects created by app_owner (including through app_migrator) receive
-- these grants. Runtime roles are not granted CREATE on the schema.
-- TRUNCATE is deliberately absent. PUBLIC loses EXECUTE on new functions.
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_api, app_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO app_reporting;

ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_api, app_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_reporting;

ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- Repair objects that already exist. Default privileges do not revise them.
DO $existing$
DECLARE
  rel record;
  seq record;
  fn record;
BEGIN
  FOR rel IN
    SELECT c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND pg_catalog.pg_get_userbyid(c.relowner) = 'app_owner'
  LOOP
    EXECUTE format(
      'REVOKE ALL ON TABLE public.%I FROM PUBLIC, app_public_report',
      rel.relname
    );
    EXECUTE format(
      'REVOKE TRUNCATE ON TABLE public.%I FROM PUBLIC, app_api, app_worker, app_reporting, app_public_report',
      rel.relname
    );
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO app_api, app_worker',
      rel.relname
    );
    EXECUTE format(
      'GRANT SELECT ON TABLE public.%I TO app_reporting',
      rel.relname
    );
    EXECUTE format(
      'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM app_reporting',
      rel.relname
    );
  END LOOP;

  FOR seq IN
    SELECT c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'S'
      AND pg_catalog.pg_get_userbyid(c.relowner) = 'app_owner'
  LOOP
    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC, app_public_report', seq.relname);
    EXECUTE format(
      'GRANT USAGE, SELECT ON SEQUENCE public.%I TO app_api, app_worker, app_reporting',
      seq.relname
    );
  END LOOP;

  FOR fn IN
    SELECT p.oid::regprocedure AS signature, p.proname
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_catalog.pg_roles owner_role ON owner_role.oid = p.proowner
    WHERE n.nspname = 'public'
      AND owner_role.rolname = 'app_owner'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn.signature);
    IF fn.proname = 'current_business_id' THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION %s FROM app_public_report',
        fn.signature
      );
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION %s TO app_api, app_worker, app_reporting',
        fn.signature
      );
    ELSIF fn.proname IN ('current_sign_in_user_id', 'current_invitation_token_hash') THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION %s FROM app_worker, app_reporting, app_public_report',
        fn.signature
      );
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_api', fn.signature);
    ELSIF fn.proname IN (
      'apply_business_rls',
      'apply_direct_business_rls',
      'apply_business_root_rls'
    ) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION %s FROM app_api, app_worker, app_reporting, app_public_report',
        fn.signature
      );
    ELSIF fn.proname IN (
      'submit_public_report',
      'open_public_site',
      'authorise_public_report_upload',
      'public_report_business'
    ) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION %s FROM app_api, app_worker, app_reporting',
        fn.signature
      );
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_public_report', fn.signature);
    ELSIF fn.proname = 'delete_expired_account_tokens' THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION %s FROM app_api, app_worker, app_reporting, app_public_report',
        fn.signature
      );
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_worker', fn.signature);
    ELSIF fn.proname IN (
      'enforce_photograph_maximum',
      'attendance_immutable',
      'guard_attachment_availability'
    ) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION %s FROM PUBLIC, app_reporting, app_public_report',
        fn.signature
      );
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION %s TO app_api, app_worker',
        fn.signature
      );
    END IF;
  END LOOP;
END
$existing$;

-- AuditEvent is append-only for runtime roles. TRUNCATE is separate from
-- DELETE in PostgreSQL. The migration that creates this table must include
-- packages/database/prisma/rls/protect-audit-event.sql in the same transaction.
-- This block closes the grants again whenever provisioning is repeated.
DO $lock$
BEGIN
  IF to_regclass('public."AuditEvent"') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public."AuditEvent" FROM PUBLIC, app_public_report';
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."AuditEvent" FROM app_api, app_worker, app_reporting, app_public_report, PUBLIC';
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public."AuditEvent" FROM app_reporting';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE public."AuditEvent" TO app_api, app_worker';
    EXECUTE 'GRANT SELECT ON TABLE public."AuditEvent" TO app_reporting';
  END IF;
END
$lock$;

-- Direct INSERT is the table privilege. Once Row-Level Security is enabled,
-- app_public_report still cannot read the table, and a reviewed function is
-- the only supported way to choose the business for a new report.
DO $public_report$
BEGIN
  IF to_regclass('public."PublicReport"') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public."PublicReport" FROM app_public_report';
    EXECUTE 'GRANT INSERT ON TABLE public."PublicReport" TO app_public_report';
  END IF;
END
$public_report$;

-- AccountToken is global. The public and reporting roles cannot read it.
-- app_api can insert a hashed token and mark it used or revoked. It cannot delete one.
-- app_worker deletes only through delete_expired_account_tokens.
DO $account_token$
BEGIN
  IF to_regclass('public."AccountToken"') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public."AccountToken" FROM PUBLIC, app_public_report, app_reporting, app_worker';
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."AccountToken" FROM app_api';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE public."AccountToken" TO app_api';
    EXECUTE 'GRANT UPDATE ("usedAt", "revokedAt") ON TABLE public."AccountToken" TO app_api';
  END IF;
END
$account_token$;

-- Migration history is system state. Runtime logins must not rewrite it.
DO $prisma_migrations$
BEGIN
  IF to_regclass('public."_prisma_migrations"') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public."_prisma_migrations" FROM PUBLIC, app_api, app_worker, app_public_report, app_reporting';
    EXECUTE 'REVOKE TRUNCATE ON TABLE public."_prisma_migrations" FROM PUBLIC, app_api, app_worker, app_public_report, app_reporting';
  END IF;
END
$prisma_migrations$;

\echo Role provisioning SQL finished
