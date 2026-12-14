# Restore rehearsal

Restore is an operator action. There is no restore screen in the application.

Production restore uses the automated backup on Azure Database for PostgreSQL. That hosting is not provisioned from this repository, so this rehearsal used a non-production copy of the local development database.

On 14 December 2026 the development database was dumped inside the PostgreSQL container and restored into a separate database, `cleaning_platform_restore_drill`. The restore completed. Both databases reported 4 businesses. The drill database and the dump file were then removed. The development database `cleaning_platform` was not replaced, and its volume was not deleted.

The same steps are not a substitute for the Azure point-in-time restore once production hosting exists. The application still does not run a backup or restore job.
