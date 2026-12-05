-- Include this in the same Prisma migration that creates AuditEvent, after
-- CREATE TABLE and before the migration commits. Prisma runs a migration in
-- one transaction, so runtime roles never see a committed table that still
-- allows UPDATE, DELETE, or TRUNCATE.
--
-- Repeat runs of infrastructure/postgres/scripts/provision-roles.sql apply
-- the same grants. Event triggers are not used: Azure Flexible Server does
-- not give the application a superuser.

REVOKE ALL ON TABLE public."AuditEvent" FROM PUBLIC, app_public_report;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."AuditEvent" FROM app_api, app_worker, app_reporting, app_public_report, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public."AuditEvent" FROM app_reporting;
GRANT SELECT, INSERT ON TABLE public."AuditEvent" TO app_api, app_worker;
GRANT SELECT ON TABLE public."AuditEvent" TO app_reporting;
