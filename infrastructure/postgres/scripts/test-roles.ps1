#Requires -Version 5.1
# Role tests run in cleaning_platform_role_test. They never create, alter, or
# drop tables in the operational database. AuditEvent and PublicReport names
# are created only inside the disposable test database so the real grant
# branches can be checked, then the test database is dropped.
$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
Set-Location $RepoRoot

$TestDatabase = "cleaning_platform_role_test"

function Read-DotEnv {
    param([string]$Path)
    $map = @{}
    foreach ($line in Get-Content -LiteralPath $Path) {
        $trimmed = $line.Trim()
        if ($trimmed.Length -eq 0 -or $trimmed.StartsWith("#")) { continue }
        $separator = $trimmed.IndexOf("=")
        if ($separator -lt 1) { continue }
        $map[$trimmed.Substring(0, $separator)] = $trimmed.Substring($separator + 1)
    }
    return $map
}

$failures = New-Object System.Collections.Generic.List[string]

function Add-Pass {
    param([string]$Message)
    Write-Host "PASS  $Message"
}

function Add-Fail {
    param([string]$Message, [string]$Detail)
    Write-Host "FAIL  $Message"
    if ($Detail) {
        Write-Host $Detail
    }
    $script:failures.Add($Message)
}

function Convert-CommandOutput {
    param($Output)
    return (($Output | ForEach-Object { "$_" }) -join "`n").Trim()
}

function Invoke-AdminSql {
    param(
        [string]$Sql,
        [string]$Database
    )
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $output = $Sql | docker compose exec -T postgres psql -U cleaning_platform_admin -d $Database -v ON_ERROR_STOP=1 -At 2>&1
        $exit = $LASTEXITCODE
        $text = Convert-CommandOutput $output
    }
    finally {
        $ErrorActionPreference = $previous
    }
    if ($exit -ne 0) {
        throw "Admin SQL failed on ${Database}: $text"
    }
    return $text
}

function Invoke-RoleSql {
    param(
        [string]$Role,
        [string]$Password,
        [string]$Sql,
        [string]$Database,
        [switch]$AllowFailure
    )
    $tempFile = New-TemporaryFile
    $utf8 = New-Object System.Text.UTF8Encoding $false
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        [System.IO.File]::WriteAllText($tempFile.FullName, "PGPASSWORD=$Password`n", $utf8)
        $output = $Sql | docker run --rm -i --network cleaning_platform_net --env-file $tempFile.FullName --entrypoint psql postgres:17.12 `
            -h postgres -U $Role -d $Database -v ON_ERROR_STOP=1 -At 2>&1
        $exit = $LASTEXITCODE
        $text = Convert-CommandOutput $output
    }
    finally {
        $ErrorActionPreference = $previous
        Remove-Item -LiteralPath $tempFile.FullName -Force -ErrorAction SilentlyContinue
    }
    if (-not $AllowFailure -and $exit -ne 0) {
        throw "SQL for $Role failed on ${Database}: $text"
    }
    return @{ Exit = $exit; Output = $text }
}

function Get-PublicTables {
    param([string]$Database)
    return Invoke-AdminSql -Database $Database -Sql @"
SELECT coalesce(string_agg(c.relname, ',' ORDER BY c.relname), '')
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r';
"@
}

function Remove-TestDatabase {
    param([string]$OperationalDatabase)
    Invoke-AdminSql -Database $OperationalDatabase -Sql @"
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = '$TestDatabase' AND pid <> pg_backend_pid();
"@ | Out-Null
    Invoke-AdminSql -Database $OperationalDatabase -Sql "DROP DATABASE IF EXISTS $TestDatabase;" | Out-Null
}

if (-not (Test-Path -LiteralPath ".env")) {
    Write-Error ".env is missing."
}

$envMap = Read-DotEnv ".env"
$operationalDatabase = $envMap.POSTGRES_DB
$migratorPassword = $envMap.POSTGRES_MIGRATOR_PASSWORD
$apiPassword = $envMap.POSTGRES_API_PASSWORD
$workerPassword = $envMap.POSTGRES_WORKER_PASSWORD
$publicReportPassword = $envMap.POSTGRES_PUBLIC_REPORT_PASSWORD
$reportingPassword = $envMap.POSTGRES_REPORTING_PASSWORD

$beforeTables = Get-PublicTables -Database $operationalDatabase

& (Join-Path $PSScriptRoot "provision-roles.ps1") -Database $operationalDatabase
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Remove-TestDatabase -OperationalDatabase $operationalDatabase
Invoke-AdminSql -Database $operationalDatabase -Sql "CREATE DATABASE $TestDatabase;" | Out-Null

try {
    & (Join-Path $PSScriptRoot "provision-roles.ps1") -Database $TestDatabase
    if ($LASTEXITCODE -ne 0) {
        throw "provisioning the test database failed with exit $LASTEXITCODE"
    }

    $attributes = Invoke-AdminSql -Database $TestDatabase -Sql @"
SELECT rolname || '|' || rolsuper || '|' || rolcreatedb || '|' || rolcreaterole || '|' || rolcanlogin || '|' || rolbypassrls || '|' || rolinherit
FROM pg_roles
WHERE rolname IN ('app_owner', 'app_migrator', 'app_api', 'app_worker', 'app_public_report', 'app_reporting')
ORDER BY rolname;
"@
    $expectedAttributes = @{
        "app_api"           = "app_api|false|false|false|true|false|false"
        "app_migrator"      = "app_migrator|false|false|false|true|false|false"
        "app_owner"         = "app_owner|false|false|false|false|false|false"
        "app_public_report" = "app_public_report|false|false|false|true|false|false"
        "app_reporting"     = "app_reporting|false|false|false|true|false|false"
        "app_worker"        = "app_worker|false|false|false|true|false|false"
    }
    $attributeLines = @($attributes -split "`n" | Where-Object { $_.Trim().Length -gt 0 })
    foreach ($line in $attributeLines) {
        $name = $line.Split("|")[0]
        if ($expectedAttributes[$name] -eq $line) {
            Add-Pass "$name attributes match"
        }
        else {
            Add-Fail "$name attributes match" $line
        }
    }

    $membership = Invoke-AdminSql -Database $TestDatabase -Sql @"
SELECT rolname || '|' || pg_has_role(rolname, 'app_owner', 'member') || '|' || pg_has_role(rolname, 'app_migrator', 'member')
FROM pg_roles
WHERE rolname IN ('app_api', 'app_worker', 'app_public_report', 'app_reporting', 'app_migrator')
ORDER BY rolname;
"@
    $expectedMembership = @(
        "app_api|false|false",
        "app_migrator|true|true",
        "app_public_report|false|false",
        "app_reporting|false|false",
        "app_worker|false|false"
    ) -join "`n"
    if ($membership -eq $expectedMembership) {
        Add-Pass "runtime roles cannot assume app_owner or app_migrator"
    }
    else {
        Add-Fail "runtime roles cannot assume app_owner or app_migrator" $membership
    }

    $tempPrivilege = Invoke-AdminSql -Database $TestDatabase -Sql @"
SELECT has_database_privilege('app_public_report', current_database(), 'TEMP')
    || '|' || has_database_privilege('app_api', current_database(), 'TEMP')
    || '|' || has_database_privilege('app_reporting', current_database(), 'TEMP');
"@
    if ($tempPrivilege -eq "false|true|true") {
        Add-Pass "temporary tables are withheld from app_public_report only"
    }
    else {
        Add-Fail "temporary tables are withheld from app_public_report only" $tempPrivilege
    }

    foreach ($login in @(
            @{ Role = "app_migrator"; Password = $migratorPassword },
            @{ Role = "app_api"; Password = $apiPassword },
            @{ Role = "app_worker"; Password = $workerPassword },
            @{ Role = "app_public_report"; Password = $publicReportPassword },
            @{ Role = "app_reporting"; Password = $reportingPassword }
        )) {
        $result = Invoke-RoleSql -Role $login.Role -Password $login.Password -Database $TestDatabase -Sql "SELECT current_user;" -AllowFailure
        if ($result.Exit -eq 0) {
            Add-Pass "$($login.Role) password login succeeded"
        }
        else {
            Add-Fail "$($login.Role) password login succeeded" $result.Output
        }
        $rejected = Invoke-RoleSql -Role $login.Role -Password "definitely-wrong-password" -Database $TestDatabase -Sql "SELECT 1;" -AllowFailure
        if ($rejected.Exit -ne 0) {
            Add-Pass "$($login.Role) rejects a wrong password"
        }
        else {
            Add-Fail "$($login.Role) rejects a wrong password" $rejected.Output
        }
    }

    $identity = Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql "SELECT session_user || '|' || current_user;"
    if ($identity.Output -eq "app_migrator|app_owner") {
        Add-Pass "app_migrator session becomes app_owner"
    }
    else {
        Add-Fail "app_migrator session becomes app_owner" $identity.Output
    }

    Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql "CREATE TABLE public.role_test_probe (id integer PRIMARY KEY, note text NOT NULL);" | Out-Null
    Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql 'CREATE TABLE public."AuditEvent" (id integer PRIMARY KEY, note text);' | Out-Null
    Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql 'CREATE TABLE public."PublicReport" (id integer PRIMARY KEY, note text);' | Out-Null
    Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql "CREATE FUNCTION public.role_test_fn() RETURNS integer LANGUAGE sql AS 'SELECT 1';" | Out-Null

    $owner = Invoke-AdminSql -Database $TestDatabase -Sql @"
SELECT pg_get_userbyid(c.relowner)
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'role_test_probe';
"@
    if ($owner -eq "app_owner") {
        Add-Pass "migration-created table is owned by app_owner"
    }
    else {
        Add-Fail "migration-created table is owned by app_owner" $owner
    }

    & (Join-Path $PSScriptRoot "provision-roles.ps1") -Database $TestDatabase
    if ($LASTEXITCODE -ne 0) {
        Add-Fail "provisioning script is repeatable" "second run exit $LASTEXITCODE"
    }
    else {
        Add-Pass "provisioning script is repeatable"
    }

    Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql "REVOKE SELECT ON TABLE public.role_test_probe FROM app_api;" | Out-Null
    & (Join-Path $PSScriptRoot "provision-roles.ps1") -Database $TestDatabase
    if ($LASTEXITCODE -ne 0) {
        Add-Fail "provisioning restores drifted table grants" "exit $LASTEXITCODE"
    }

    $insert = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "INSERT INTO public.role_test_probe (id, note) VALUES (1, 'api');" -AllowFailure
    $update = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "UPDATE public.role_test_probe SET note = 'api-updated' WHERE id = 1;" -AllowFailure
    $select = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "SELECT note FROM public.role_test_probe WHERE id = 1;" -AllowFailure
    if ($insert.Exit -eq 0 -and $update.Exit -eq 0 -and $select.Output -eq "api-updated") {
        Add-Pass "app_api can insert, update, and select an operational table"
    }
    else {
        Add-Fail "app_api can insert, update, and select an operational table" ($insert.Output + "`n" + $update.Output + "`n" + $select.Output)
    }

    $apiCreateTable = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "CREATE TABLE public.role_test_api_should_fail (id integer);" -AllowFailure
    if ($apiCreateTable.Exit -ne 0 -and $apiCreateTable.Output -match "permission denied") {
        Add-Pass "app_api cannot create a table"
    }
    else {
        Add-Fail "app_api cannot create a table" $apiCreateTable.Output
    }

    $workerInsert = Invoke-RoleSql -Role "app_worker" -Password $workerPassword -Database $TestDatabase -Sql "INSERT INTO public.role_test_probe (id, note) VALUES (2, 'worker');" -AllowFailure
    $workerCreate = Invoke-RoleSql -Role "app_worker" -Password $workerPassword -Database $TestDatabase -Sql "CREATE TABLE public.role_test_worker_should_fail (id integer);" -AllowFailure
    if ($workerInsert.Exit -eq 0 -and $workerCreate.Exit -ne 0) {
        Add-Pass "app_worker can write data and cannot create a table"
    }
    else {
        Add-Fail "app_worker can write data and cannot create a table" ($workerInsert.Output + "`n" + $workerCreate.Output)
    }

    $reportSelect = Invoke-RoleSql -Role "app_reporting" -Password $reportingPassword -Database $TestDatabase -Sql "SELECT count(*) FROM public.role_test_probe;" -AllowFailure
    $reportInsert = Invoke-RoleSql -Role "app_reporting" -Password $reportingPassword -Database $TestDatabase -Sql "INSERT INTO public.role_test_probe (id, note) VALUES (3, 'no');" -AllowFailure
    if ($reportSelect.Output -eq "2" -and $reportInsert.Exit -ne 0) {
        Add-Pass "app_reporting can select and cannot insert"
    }
    else {
        Add-Fail "app_reporting can select and cannot insert" ($reportSelect.Output + "`n" + $reportInsert.Output)
    }

    $publicSelect = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "SELECT count(*) FROM public.role_test_probe;" -AllowFailure
    $publicInsertOther = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "INSERT INTO public.role_test_probe (id, note) VALUES (4, 'no');" -AllowFailure
    if ($publicSelect.Exit -ne 0 -and $publicSelect.Output -match "permission denied" -and $publicInsertOther.Exit -ne 0) {
        Add-Pass "app_public_report cannot read or write ordinary operational tables"
    }
    else {
        Add-Fail "app_public_report cannot read or write ordinary operational tables" ($publicSelect.Output + "`n" + $publicInsertOther.Output)
    }

    $publicInsert = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "INSERT INTO public.""PublicReport"" (id, note) VALUES (1, 'report');" -AllowFailure
    $publicReadReport = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "SELECT count(*) FROM public.""PublicReport"";" -AllowFailure
    $publicUpdateReport = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "UPDATE public.""PublicReport"" SET note = 'changed' WHERE id = 1;" -AllowFailure
    $publicDeleteReport = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "DELETE FROM public.""PublicReport"" WHERE id = 1;" -AllowFailure
    if ($publicInsert.Exit -eq 0 -and $publicReadReport.Exit -ne 0 -and $publicUpdateReport.Exit -ne 0 -and $publicDeleteReport.Exit -ne 0) {
        Add-Pass "app_public_report can insert PublicReport and cannot read, update, or delete it"
    }
    else {
        Add-Fail "app_public_report can insert PublicReport and cannot read, update, or delete it" ($publicInsert.Output + "`n" + $publicReadReport.Output + "`n" + $publicUpdateReport.Output + "`n" + $publicDeleteReport.Output)
    }

    $auditInsert = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "INSERT INTO public.""AuditEvent"" (id, note) VALUES (1, 'created');" -AllowFailure
    $auditUpdate = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "UPDATE public.""AuditEvent"" SET note = 'changed' WHERE id = 1;" -AllowFailure
    $auditDelete = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "DELETE FROM public.""AuditEvent"" WHERE id = 1;" -AllowFailure
    $auditTruncate = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "TRUNCATE public.""AuditEvent"";" -AllowFailure
    if ($auditInsert.Exit -eq 0 -and $auditUpdate.Exit -ne 0 -and $auditDelete.Exit -ne 0 -and $auditTruncate.Exit -ne 0) {
        Add-Pass "app_api can insert AuditEvent and cannot update, delete, or truncate it"
    }
    else {
        Add-Fail "app_api can insert AuditEvent and cannot update, delete, or truncate it" ($auditInsert.Output + "`n" + $auditUpdate.Output + "`n" + $auditDelete.Output + "`n" + $auditTruncate.Output)
    }

    $functionCall = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "SELECT public.role_test_fn();" -AllowFailure
    $publicExecute = Invoke-AdminSql -Database $TestDatabase -Sql "SELECT has_function_privilege('public', 'public.role_test_fn()', 'EXECUTE');"
    if ($functionCall.Exit -ne 0 -and $publicExecute -eq "f") {
        Add-Pass "functions created by app_owner are not executable by PUBLIC"
    }
    else {
        Add-Fail "functions created by app_owner are not executable by PUBLIC" ($functionCall.Output + "`n" + $publicExecute)
    }

    $setRole = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "SET ROLE app_owner;" -AllowFailure
    $setMigrator = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "SET ROLE app_api;" -AllowFailure
    if ($setRole.Exit -ne 0 -and $setMigrator.Exit -ne 0) {
        Add-Pass "runtime roles cannot become a more privileged role"
    }
    else {
        Add-Fail "runtime roles cannot become a more privileged role" ($setRole.Output + "`n" + $setMigrator.Output)
    }

    $createRole = Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql "CREATE ROLE role_test_should_fail NOLOGIN;" -AllowFailure
    if ($createRole.Exit -ne 0) {
        Add-Pass "app_migrator cannot create roles"
    }
    else {
        Add-Fail "app_migrator cannot create roles" $createRole.Output
    }

    $createDatabase = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "CREATE DATABASE role_test_should_fail;" -AllowFailure
    if ($createDatabase.Exit -ne 0) {
        Add-Pass "app_api cannot create databases"
    }
    else {
        Add-Fail "app_api cannot create databases" $createDatabase.Output
    }
}
finally {
    Remove-TestDatabase -OperationalDatabase $operationalDatabase
}

$databaseGone = Invoke-AdminSql -Database $operationalDatabase -Sql "SELECT count(*) FROM pg_database WHERE datname = '$TestDatabase';"
if ($databaseGone -eq "0") {
    Add-Pass "role test database was removed"
}
else {
    Add-Fail "role test database was removed" $databaseGone
}

$afterTables = Get-PublicTables -Database $operationalDatabase
if ($afterTables -eq $beforeTables) {
    Add-Pass "operational database tables were not changed"
}
else {
    Add-Fail "operational database tables were not changed" "before=$beforeTables`nafter=$afterTables"
}

if ($failures.Count -gt 0) {
    Write-Host ""
    Write-Host "$($failures.Count) role test(s) failed."
    exit 1
}

Write-Host ""
Write-Host "All role tests passed."
