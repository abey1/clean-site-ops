#Requires -Version 5.1
param(
    [string]$Database = ""
)
$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
Set-Location $RepoRoot

function Read-DotEnv {
    param([string]$Path)
    $map = @{}
    foreach ($line in Get-Content -LiteralPath $Path) {
        $trimmed = $line.Trim()
        if ($trimmed.Length -eq 0 -or $trimmed.StartsWith("#")) {
            continue
        }
        $separator = $trimmed.IndexOf("=")
        if ($separator -lt 1) {
            continue
        }
        $key = $trimmed.Substring(0, $separator)
        $value = $trimmed.Substring($separator + 1)
        $map[$key] = $value
    }
    return $map
}

if (-not (Test-Path -LiteralPath ".env")) {
    Write-Error ".env is missing. Copy .env.example to .env and set the role passwords."
}

$envMap = Read-DotEnv ".env"
$required = @(
    "POSTGRES_USER",
    "POSTGRES_DB",
    "POSTGRES_MIGRATOR_PASSWORD",
    "POSTGRES_API_PASSWORD",
    "POSTGRES_WORKER_PASSWORD",
    "POSTGRES_PUBLIC_REPORT_PASSWORD",
    "POSTGRES_REPORTING_PASSWORD"
)

foreach ($key in $required) {
    if (-not $envMap.ContainsKey($key) -or [string]::IsNullOrWhiteSpace($envMap[$key])) {
        Write-Error "$key is missing from .env"
    }
    if ($envMap[$key] -eq "replace-with-a-long-random-password") {
        Write-Error "$key still contains the example placeholder"
    }
}

if ([string]::IsNullOrWhiteSpace($Database)) {
    $Database = $envMap.POSTGRES_DB
}

$tempFile = New-TemporaryFile
$utf8 = New-Object System.Text.UTF8Encoding $false
$envLines = @(
    "POSTGRES_MIGRATOR_PASSWORD=$($envMap.POSTGRES_MIGRATOR_PASSWORD)",
    "POSTGRES_API_PASSWORD=$($envMap.POSTGRES_API_PASSWORD)",
    "POSTGRES_WORKER_PASSWORD=$($envMap.POSTGRES_WORKER_PASSWORD)",
    "POSTGRES_PUBLIC_REPORT_PASSWORD=$($envMap.POSTGRES_PUBLIC_REPORT_PASSWORD)",
    "POSTGRES_REPORTING_PASSWORD=$($envMap.POSTGRES_REPORTING_PASSWORD)"
) -join "`n"

try {
    [System.IO.File]::WriteAllText($tempFile.FullName, $envLines + "`n", $utf8)
    $sqlPath = Join-Path $PSScriptRoot "provision-roles.sql"
    Get-Content -Raw -LiteralPath $sqlPath | docker exec -i --env-file $tempFile.FullName cleaning-platform-postgres `
        psql -U $envMap.POSTGRES_USER -d $Database -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
}
finally {
    Remove-Item -LiteralPath $tempFile.FullName -Force -ErrorAction SilentlyContinue
}

Write-Host "Role provisioning completed."
