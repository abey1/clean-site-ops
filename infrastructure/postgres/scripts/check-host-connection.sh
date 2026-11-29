#!/bin/sh
# Connect through the published host port, the same path a Windows process uses.
set -eu

: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"
: "${POSTGRES_HOST_PORT:?POSTGRES_HOST_PORT is required}"

export PGPASSWORD="$POSTGRES_PASSWORD"

psql \
  -h host.docker.internal \
  -p "$POSTGRES_HOST_PORT" \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  -v ON_ERROR_STOP=1 \
  -c "SELECT current_database() AS database, current_user AS db_user, inet_server_port() AS server_port;"
