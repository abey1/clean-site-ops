# Database backups

Release 1 does not run a backup job in the application. The API and the worker do not dump the database, and there is no archive database and no backup table.

Production backups are the automated backups on Azure Database for PostgreSQL. Restore in production uses that managed backup. The application roles do not receive backup credentials.

The local Docker database is the development copy. Its data stays in the named volume `cleaning_platform_postgres_data`. Stopping the containers keeps that volume. That volume is not the production backup.

Azure hosting is not provisioned from this repository. When that hosting is created, automated backups stay on the managed database, and this application still does not add its own backup job.
