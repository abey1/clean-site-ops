# PostgreSQL first-boot scripts

Files in this directory are mounted at `/docker-entrypoint-initdb.d`.

The official PostgreSQL image runs `*.sql`, `*.sql.gz`, and `*.sh` files here only when it initializes an empty data directory. They do not run again on later container starts. Do not rely on this directory to provision roles or repair an existing database.

This directory intentionally has no SQL. Role provisioning is `infrastructure/postgres/scripts/provision-roles.sql`, run by `pnpm db:provision-roles`, because a script placed here would not run again after the data volume already exists.
