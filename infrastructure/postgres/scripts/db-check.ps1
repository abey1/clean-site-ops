#Requires -Version 5.1
$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
Set-Location $RepoRoot

if (-not (Test-Path -LiteralPath ".env")) {
    Write-Error ".env is missing. Copy .env.example to .env and set POSTGRES_PASSWORD."
}

Write-Host "Container health and in-container connection"
docker compose exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" && psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT current_database() AS database, current_user AS db_user, inet_server_port() AS server_port;"'
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Write-Host "Host-published connection through host.docker.internal"
$HostCheck = Join-Path $RepoRoot "infrastructure\postgres\scripts\check-host-connection.sh"
docker run --rm --env-file .env --entrypoint sh -v "${HostCheck}:/check-host-connection.sh:ro" postgres:17.12 /check-host-connection.sh
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Write-Host "Database connectivity checks passed."
