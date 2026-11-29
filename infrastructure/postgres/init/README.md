# PostgreSQL first-boot scripts

Files in this directory are mounted at `/docker-entrypoint-initdb.d`.

The official PostgreSQL image runs `*.sql`, `*.sql.gz`, and `*.sh` files here only when it initializes an empty data directory. They do not run again on later container starts. Do not rely on this directory to provision roles or repair an existing database.

Stage 1 intentionally has no SQL here. Application tables, roles, and grants are later stages.
