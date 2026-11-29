# Local PostgreSQL 17 for the Cleaning Operations platform.
# Major 17 matches Azure Database for PostgreSQL Flexible Server.
# 17.12 is the official image patch current as of 12 November 2026.
#
# No packages are installed on top of the official image. It already
# includes the server, psql, pg_isready, initdb, and the entrypoint that
# runs /docker-entrypoint-initdb.d when the data directory is empty.
FROM postgres:17.12
