#Requires -Version 5.1
# RLS tests use cleaning_platform_rls_test and drop that database at the end.
# They do not create or delete operational business tables.
$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
Set-Location $RepoRoot

$TestDatabase = "cleaning_platform_rls_test"
$BusinessA = "11111111-1111-4111-8111-111111111111"
$BusinessB = "22222222-2222-4222-8222-222222222222"
$RecordA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
$RecordB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
$SiteA = "33333333-3333-4333-8333-333333333333"
$SiteB = "44444444-4444-4444-8444-444444444444"
$AuditA = "55555555-5555-4555-8555-555555555555"
$AuditB = "66666666-6666-4666-8666-666666666666"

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
$hostPort = $envMap.POSTGRES_HOST_PORT
if ([string]::IsNullOrWhiteSpace($hostPort)) {
    $hostPort = "5432"
}

$beforeTables = Get-PublicTables -Database $operationalDatabase
Remove-TestDatabase -OperationalDatabase $operationalDatabase
Invoke-AdminSql -Database $operationalDatabase -Sql "CREATE DATABASE $TestDatabase;" | Out-Null

try {
    & (Join-Path $PSScriptRoot "provision-roles.ps1") -Database $TestDatabase
    if ($LASTEXITCODE -ne 0) {
        throw "provisioning the RLS test database failed with exit $LASTEXITCODE"
    }

    $migrationPath = Join-Path $RepoRoot "packages\database\prisma\migrations\20261130100000_rls_infrastructure\migration.sql"
    $migrationSql = Get-Content -Raw -LiteralPath $migrationPath
    $migration = Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql $migrationSql -AllowFailure
    if ($migration.Exit -ne 0) {
        throw "RLS infrastructure migration failed: $($migration.Output)"
    }

    $fixtureSql = @"
CREATE TABLE public.rls_test_record (
  id uuid PRIMARY KEY,
  "businessId" uuid NOT NULL,
  note text NOT NULL
);
CREATE TABLE public.rls_test_site (
  id uuid PRIMARY KEY,
  "businessId" uuid NOT NULL
);
CREATE TABLE public.rls_test_assignment (
  id uuid PRIMARY KEY,
  "siteId" uuid NOT NULL,
  "cleanerBusinessId" uuid NOT NULL
);
CREATE TABLE public.rls_test_token (
  "tokenHash" text PRIMARY KEY,
  "businessId" uuid NOT NULL
);
CREATE TABLE public.rls_test_public_report (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "businessId" uuid NOT NULL,
  body text NOT NULL
);
CREATE TABLE public."AuditEvent" (
  id uuid PRIMARY KEY,
  "businessId" uuid NOT NULL,
  note text NOT NULL
);
CREATE TABLE public.rls_test_plain (
  id integer PRIMARY KEY
);
SELECT public.apply_direct_business_rls('public.rls_test_record');
SELECT public.apply_direct_business_rls('public.rls_test_site');
SELECT public.apply_direct_business_rls('public.rls_test_token');
SELECT public.apply_direct_business_rls('public.rls_test_public_report');
SELECT public.apply_direct_business_rls('public."AuditEvent"');
SELECT public.apply_business_rls(
  'public.rls_test_assignment',
  'EXISTS (SELECT 1 FROM public.rls_test_site AS site WHERE site.id = "siteId" AND site."businessId" = public.current_business_id()) AND "cleanerBusinessId" = public.current_business_id()',
  'EXISTS (SELECT 1 FROM public.rls_test_site AS site WHERE site.id = "siteId" AND site."businessId" = public.current_business_id()) AND "cleanerBusinessId" = public.current_business_id()',
  true
);
DROP POLICY IF EXISTS owner_token_lookup ON public.rls_test_token;
CREATE POLICY owner_token_lookup ON public.rls_test_token
  FOR SELECT TO app_owner USING (true);
CREATE FUNCTION public.rls_test_submit_public_report(p_token text, p_body text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS `$`$
DECLARE
  resolved_business uuid;
  report_id uuid;
BEGIN
  SELECT "businessId" INTO resolved_business
  FROM public.rls_test_token
  WHERE "tokenHash" = p_token;
  IF resolved_business IS NULL THEN
    RAISE EXCEPTION 'invalid token' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.set_config('app.business_id', resolved_business::text, true);
  INSERT INTO public.rls_test_public_report ("businessId", body)
  VALUES (resolved_business, p_body)
  RETURNING id INTO report_id;
  RETURN report_id;
END;
`$`$;
REVOKE ALL ON FUNCTION public.rls_test_submit_public_report(text, text) FROM PUBLIC, app_api, app_worker, app_reporting;
GRANT EXECUTE ON FUNCTION public.rls_test_submit_public_report(text, text) TO app_public_report;
GRANT INSERT ON TABLE public.rls_test_public_report TO app_public_report;
"@
    Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql $fixtureSql | Out-Null

    $missingColumn = Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql "SELECT public.apply_direct_business_rls('public.rls_test_plain');" -AllowFailure
    if ($missingColumn.Exit -ne 0 -and $missingColumn.Output -match "businessId") {
        Add-Pass "direct RLS refuses a table without businessId"
    }
    else {
        Add-Fail "direct RLS refuses a table without businessId" $missingColumn.Output
    }

    $seedSql = @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
INSERT INTO public.rls_test_record (id, "businessId", note) VALUES ('$RecordA', '$BusinessA', 'alpha');
INSERT INTO public.rls_test_site (id, "businessId") VALUES ('$SiteA', '$BusinessA');
INSERT INTO public.rls_test_token ("tokenHash", "businessId") VALUES ('token-a', '$BusinessA');
INSERT INTO public."AuditEvent" (id, "businessId", note) VALUES ('$AuditA', '$BusinessA', 'audit-a');
COMMIT;
BEGIN;
SELECT set_config('app.business_id', '$BusinessB', true);
INSERT INTO public.rls_test_record (id, "businessId", note) VALUES ('$RecordB', '$BusinessB', 'beta');
INSERT INTO public.rls_test_site (id, "businessId") VALUES ('$SiteB', '$BusinessB');
INSERT INTO public.rls_test_token ("tokenHash", "businessId") VALUES ('token-b', '$BusinessB');
INSERT INTO public."AuditEvent" (id, "businessId", note) VALUES ('$AuditB', '$BusinessB', 'audit-b');
COMMIT;
"@
    Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql $seedSql | Out-Null

    & (Join-Path $PSScriptRoot "provision-roles.ps1") -Database $TestDatabase
    if ($LASTEXITCODE -ne 0) {
        Add-Fail "provisioning remains repeatable with RLS installed" "exit $LASTEXITCODE"
    }
    else {
        Add-Pass "provisioning remains repeatable with RLS installed"
    }

    $forced = Invoke-AdminSql -Database $TestDatabase -Sql @"
SELECT c.relname || '|' || c.relrowsecurity || '|' || c.relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('rls_test_record', 'AuditEvent')
ORDER BY c.relname;
"@
    if ($forced -eq "AuditEvent|true|true`nrls_test_record|true|true") {
        Add-Pass "business tables force row-level security"
    }
    else {
        Add-Fail "business tables force row-level security" $forced
    }

    function Test-BusinessRead {
        param([string]$Role, [string]$Password, [string]$BusinessId, [string]$Expected)
        $sql = @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessId', true);
SELECT string_agg(note, ',' ORDER BY note) FROM public.rls_test_record;
COMMIT;
"@
        $result = Invoke-RoleSql -Role $Role -Password $Password -Database $TestDatabase -Sql $sql -AllowFailure
        $lines = @($result.Output -split "`n" | Where-Object { $_ -and $_ -ne "BEGIN" -and $_ -ne "COMMIT" -and $_ -notmatch "^set_config$" -and $_ -notmatch "^SELECT" })
        $notes = ($lines | Select-Object -Last 1)
        if ($result.Exit -eq 0 -and $notes -eq $Expected) {
            Add-Pass "$Role reads $Expected for its business context"
        }
        else {
            Add-Fail "$Role reads $Expected for its business context" $result.Output
        }
    }

    Test-BusinessRead -Role "app_api" -Password $apiPassword -BusinessId $BusinessA -Expected "alpha"
    Test-BusinessRead -Role "app_api" -Password $apiPassword -BusinessId $BusinessB -Expected "beta"
    Test-BusinessRead -Role "app_worker" -Password $workerPassword -BusinessId $BusinessA -Expected "alpha"
    Test-BusinessRead -Role "app_reporting" -Password $reportingPassword -BusinessId $BusinessB -Expected "beta"

    $noContext = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "SELECT count(*) FROM public.rls_test_record;" -AllowFailure
    $emptyContext = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "BEGIN; SELECT set_config('app.business_id', '', true); SELECT count(*) FROM public.rls_test_record; ROLLBACK;" -AllowFailure
    $invalidContext = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "BEGIN; SELECT set_config('app.business_id', 'not-a-uuid', true); SELECT count(*) FROM public.rls_test_record; ROLLBACK;" -AllowFailure
    $emptyCount = @($emptyContext.Output -split "`n" | Where-Object { $_ -match '^\d+$' } | Select-Object -Last 1)
    $invalidCount = @($invalidContext.Output -split "`n" | Where-Object { $_ -match '^\d+$' } | Select-Object -Last 1)
    if ($noContext.Output -eq "0" -and $emptyCount -eq "0" -and $invalidCount -eq "0") {
        Add-Pass "missing, empty, and invalid business contexts see no business rows"
    }
    else {
        Add-Fail "missing, empty, and invalid business contexts see no business rows" ($noContext.Output + "`n" + $emptyContext.Output + "`n" + $invalidContext.Output)
    }

    $ownerBlind = Invoke-RoleSql -Role "app_migrator" -Password $migratorPassword -Database $TestDatabase -Sql "SELECT count(*) FROM public.rls_test_record;" -AllowFailure
    if ($ownerBlind.Output -eq "0") {
        Add-Pass "the table owner does not bypass forced business isolation"
    }
    else {
        Add-Fail "the table owner does not bypass forced business isolation" $ownerBlind.Output
    }

    $insertOther = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
INSERT INTO public.rls_test_record (id, "businessId", note)
VALUES ('99999999-9999-4999-8999-999999999999', '$BusinessB', 'smuggled');
COMMIT;
"@ -AllowFailure
    $insertOwn = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
INSERT INTO public.rls_test_record (id, "businessId", note)
VALUES ('99999999-9999-4999-8999-999999999999', '$BusinessA', 'owned');
COMMIT;
"@ -AllowFailure
    if ($insertOther.Exit -ne 0 -and $insertOwn.Exit -eq 0) {
        Add-Pass "a business can insert only its own businessId"
    }
    else {
        Add-Fail "a business can insert only its own businessId" ($insertOther.Output + "`n" + $insertOwn.Output)
    }

    $moveBusiness = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
UPDATE public.rls_test_record SET "businessId" = '$BusinessB' WHERE id = '$RecordA';
ROLLBACK;
"@ -AllowFailure
    if ($moveBusiness.Exit -ne 0) {
        Add-Pass "a business cannot move its row to another business"
    }
    else {
        Add-Fail "a business cannot move its row to another business" $moveBusiness.Output
    }

    $updateOther = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
UPDATE public.rls_test_record SET note = 'changed' WHERE id = '$RecordB';
SELECT count(*) FROM public.rls_test_record WHERE note = 'changed';
ROLLBACK;
"@ -AllowFailure
    $updateCount = @($updateOther.Output -split "`n" | Where-Object { $_ -match '^\d+$' } | Select-Object -Last 1)
    if ($updateOther.Exit -eq 0 -and $updateCount -eq "0") {
        Add-Pass "a business cannot update another business row"
    }
    else {
        Add-Fail "a business cannot update another business row" $updateOther.Output
    }

    $deleteOther = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
DELETE FROM public.rls_test_record WHERE id = '$RecordB';
COMMIT;
"@ -AllowFailure
    $stillThere = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessB', true);
SELECT note FROM public.rls_test_record WHERE id = '$RecordB';
COMMIT;
"@ -AllowFailure
    if ($deleteOther.Exit -eq 0 -and $stillThere.Output -match "beta") {
        Add-Pass "a business cannot delete another business row"
    }
    else {
        Add-Fail "a business cannot delete another business row" ($deleteOther.Output + "`n" + $stillThere.Output)
    }

    $crossLink = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
INSERT INTO public.rls_test_assignment (id, "siteId", "cleanerBusinessId")
VALUES ('77777777-7777-4777-8777-777777777777', '$SiteA', '$BusinessB');
ROLLBACK;
"@ -AllowFailure
    if ($crossLink.Exit -ne 0) {
        Add-Pass "a cross-business relationship is rejected"
    }
    else {
        Add-Fail "a cross-business relationship is rejected" $crossLink.Output
    }

    $sameLink = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
INSERT INTO public.rls_test_assignment (id, "siteId", "cleanerBusinessId")
VALUES ('77777777-7777-4777-8777-777777777777', '$SiteA', '$BusinessA');
COMMIT;
"@ -AllowFailure
    if ($sameLink.Exit -eq 0) {
        Add-Pass "a relationship inside the same business is accepted"
    }
    else {
        Add-Fail "a relationship inside the same business is accepted" $sameLink.Output
    }

    $afterCommit = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
SELECT count(*) FROM public.rls_test_record;
COMMIT;
SELECT coalesce(current_setting('app.business_id', true), '');
SELECT count(*) FROM public.rls_test_record;
"@ -AllowFailure
    $commitLines = @($afterCommit.Output -split "`n" | Where-Object { $_ -match '^\d+$' -or $_ -eq "" })
    $counts = @($afterCommit.Output -split "`n" | Where-Object { $_ -match '^\d+$' })
    if ($afterCommit.Exit -eq 0 -and $counts.Count -ge 2 -and $counts[0] -ne "0" -and $counts[-1] -eq "0") {
        Add-Pass "business context ends when the transaction commits"
    }
    else {
        Add-Fail "business context ends when the transaction commits" $afterCommit.Output
    }

    $afterRollback = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
ROLLBACK;
SELECT coalesce(current_setting('app.business_id', true), '');
SELECT count(*) FROM public.rls_test_record;
"@ -AllowFailure
    $rollbackCount = @($afterRollback.Output -split "`n" | Where-Object { $_ -match '^\d+$' } | Select-Object -Last 1)
    if ($afterRollback.Exit -eq 0 -and $rollbackCount -eq "0") {
        Add-Pass "business context ends when the transaction rolls back"
    }
    else {
        Add-Fail "business context ends when the transaction rolls back" $afterRollback.Output
    }

    $concurrentA = Start-Job -ScriptBlock {
        param($Password, $Database, $BusinessId)
        $tempFile = New-TemporaryFile
        $utf8 = New-Object System.Text.UTF8Encoding $false
        [System.IO.File]::WriteAllText($tempFile.FullName, "PGPASSWORD=$Password`n", $utf8)
        $sql = @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessId', true);
SELECT note FROM public.rls_test_record WHERE note IN ('alpha', 'beta') ORDER BY note;
COMMIT;
"@
        $output = $sql | docker run --rm -i --network cleaning_platform_net --env-file $tempFile.FullName --entrypoint psql postgres:17.12 -h postgres -U app_api -d $Database -v ON_ERROR_STOP=1 -At 2>&1
        Remove-Item -LiteralPath $tempFile.FullName -Force -ErrorAction SilentlyContinue
        return (($output | ForEach-Object { "$_" }) -join "`n")
    } -ArgumentList $apiPassword, $TestDatabase, $BusinessA
    $concurrentB = Start-Job -ScriptBlock {
        param($Password, $Database, $BusinessId)
        $tempFile = New-TemporaryFile
        $utf8 = New-Object System.Text.UTF8Encoding $false
        [System.IO.File]::WriteAllText($tempFile.FullName, "PGPASSWORD=$Password`n", $utf8)
        $sql = @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessId', true);
SELECT note FROM public.rls_test_record WHERE note IN ('alpha', 'beta') ORDER BY note;
COMMIT;
"@
        $output = $sql | docker run --rm -i --network cleaning_platform_net --env-file $tempFile.FullName --entrypoint psql postgres:17.12 -h postgres -U app_worker -d $Database -v ON_ERROR_STOP=1 -At 2>&1
        Remove-Item -LiteralPath $tempFile.FullName -Force -ErrorAction SilentlyContinue
        return (($output | ForEach-Object { "$_" }) -join "`n")
    } -ArgumentList $workerPassword, $TestDatabase, $BusinessB
    $concurrentTextA = (Receive-Job -Job $concurrentA -Wait) -join "`n"
    $concurrentTextB = (Receive-Job -Job $concurrentB -Wait) -join "`n"
    Remove-Job -Job $concurrentA, $concurrentB -Force
    if ($concurrentTextA -match "alpha" -and $concurrentTextA -notmatch "beta" -and $concurrentTextB -match "beta" -and $concurrentTextB -notmatch "alpha") {
        Add-Pass "concurrent API and worker contexts stay isolated"
    }
    else {
        Add-Fail "concurrent API and worker contexts stay isolated" ($concurrentTextA + "`n---`n" + $concurrentTextB)
    }

    $reportInsert = Invoke-RoleSql -Role "app_reporting" -Password $reportingPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
INSERT INTO public.rls_test_record (id, "businessId", note)
VALUES ('88888888-8888-4888-8888-888888888888', '$BusinessA', 'report-write');
ROLLBACK;
"@ -AllowFailure
    if ($reportInsert.Exit -ne 0) {
        Add-Pass "reporting can read its business and cannot write"
    }
    else {
        Add-Fail "reporting can read its business and cannot write" $reportInsert.Output
    }

    $publicRead = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "SELECT count(*) FROM public.rls_test_record;" -AllowFailure
    $publicDirect = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "INSERT INTO public.rls_test_public_report (""businessId"", body) VALUES ('$BusinessA', 'direct');" -AllowFailure
    $publicFunction = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "SELECT public.rls_test_submit_public_report('token-a', 'from-token');" -AllowFailure
    $publicBadToken = Invoke-RoleSql -Role "app_public_report" -Password $publicReportPassword -Database $TestDatabase -Sql "SELECT public.rls_test_submit_public_report('missing', 'no');" -AllowFailure
    $storedReport = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessA', true);
SELECT body FROM public.rls_test_public_report;
COMMIT;
"@ -AllowFailure
    $hiddenReport = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql @"
BEGIN;
SELECT set_config('app.business_id', '$BusinessB', true);
SELECT count(*) FROM public.rls_test_public_report WHERE body = 'from-token';
COMMIT;
"@ -AllowFailure
    $hiddenCount = @($hiddenReport.Output -split "`n" | Where-Object { $_ -match '^\d+$' } | Select-Object -Last 1)
    if ($publicRead.Exit -ne 0 -and $publicDirect.Exit -ne 0 -and $publicFunction.Exit -eq 0 -and $publicBadToken.Exit -ne 0 -and $storedReport.Output -match "from-token" -and $hiddenCount -eq "0") {
        Add-Pass "public reporting inserts only through the token function"
    }
    else {
        Add-Fail "public reporting inserts only through the token function" ($publicRead.Output + "`n" + $publicDirect.Output + "`n" + $publicFunction.Output + "`n" + $publicBadToken.Output + "`n" + $storedReport.Output + "`n" + $hiddenReport.Output)
    }

    $disableRls = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "ALTER TABLE public.rls_test_record DISABLE ROW LEVEL SECURITY;" -AllowFailure
    $setRole = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "SET ROLE app_owner;" -AllowFailure
    $rowSecurityOff = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "SET row_security = off; SELECT count(*) FROM public.rls_test_record;" -AllowFailure
    if ($disableRls.Exit -ne 0 -and $setRole.Exit -ne 0 -and $rowSecurityOff.Exit -ne 0) {
        Add-Pass "runtime roles cannot disable or bypass row-level security"
    }
    else {
        Add-Fail "runtime roles cannot disable or bypass row-level security" ($disableRls.Output + "`n" + $setRole.Output + "`n" + $rowSecurityOff.Output)
    }

    $auditUpdate = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "UPDATE public.""AuditEvent"" SET note = 'changed' WHERE id = '$AuditA';" -AllowFailure
    $auditDelete = Invoke-RoleSql -Role "app_worker" -Password $workerPassword -Database $TestDatabase -Sql "DELETE FROM public.""AuditEvent"" WHERE id = '$AuditA';" -AllowFailure
    $auditTruncate = Invoke-RoleSql -Role "app_reporting" -Password $reportingPassword -Database $TestDatabase -Sql "TRUNCATE public.""AuditEvent"";" -AllowFailure
    if ($auditUpdate.Exit -ne 0 -and $auditDelete.Exit -ne 0 -and $auditTruncate.Exit -ne 0) {
        Add-Pass "runtime roles cannot update, delete, or truncate AuditEvent"
    }
    else {
        Add-Fail "runtime roles cannot update, delete, or truncate AuditEvent" ($auditUpdate.Output + "`n" + $auditDelete.Output + "`n" + $auditTruncate.Output)
    }

    & (Join-Path $PSScriptRoot "provision-roles.ps1") -Database $TestDatabase
    $provisionExit = $LASTEXITCODE
    $stillForced = Invoke-AdminSql -Database $TestDatabase -Sql "SELECT relforcerowsecurity::text FROM pg_class WHERE relname = 'rls_test_record';"
    $stillIsolated = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "BEGIN; SELECT set_config('app.business_id', '$BusinessA', true); SELECT string_agg(note, ',' ORDER BY note) FROM public.rls_test_record WHERE note IN ('alpha', 'beta'); COMMIT;" -AllowFailure
    $auditStillLocked = Invoke-RoleSql -Role "app_api" -Password $apiPassword -Database $TestDatabase -Sql "TRUNCATE public.""AuditEvent"";" -AllowFailure
    if ($provisionExit -eq 0 -and $stillForced -eq "true" -and $stillIsolated.Output -match "alpha" -and $stillIsolated.Output -notmatch "beta" -and $auditStillLocked.Exit -ne 0) {
        Add-Pass "repeating provisioning does not weaken RLS or audit protection"
    }
    else {
        Add-Fail "repeating provisioning does not weaken RLS or audit protection" ($stillForced + "`n" + $stillIsolated.Output + "`n" + $auditStillLocked.Output)
    }

    node .\node_modules\typescript\bin\tsc -p packages\database\tsconfig.json --pretty false
    if ($LASTEXITCODE -ne 0) {
        Add-Fail "database package typecheck" "tsc exit $LASTEXITCODE"
    }
    else {
        $previousUrl = $env:DATABASE_URL
        $previousA = $env:RLS_BUSINESS_A
        $previousB = $env:RLS_BUSINESS_B
        try {
            $env:RLS_BUSINESS_A = $BusinessA
            $env:RLS_BUSINESS_B = $BusinessB
            $env:DATABASE_URL = "postgresql://app_api:$([uri]::EscapeDataString($apiPassword))@127.0.0.1:${hostPort}/$TestDatabase"
            $previousErrorAction = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            $nodeOutput = node .\packages\database\dist\run-business-context-check.js 2>&1
            $nodeExit = $LASTEXITCODE
            $ErrorActionPreference = $previousErrorAction
            $nodeText = Convert-CommandOutput $nodeOutput
            if ($nodeExit -eq 0) {
                Write-Host $nodeText
            }
            else {
                Add-Fail "Prisma business context" $nodeText
            }
        }
        finally {
            if ($null -eq $previousUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue } else { $env:DATABASE_URL = $previousUrl }
            if ($null -eq $previousA) { Remove-Item Env:RLS_BUSINESS_A -ErrorAction SilentlyContinue } else { $env:RLS_BUSINESS_A = $previousA }
            if ($null -eq $previousB) { Remove-Item Env:RLS_BUSINESS_B -ErrorAction SilentlyContinue } else { $env:RLS_BUSINESS_B = $previousB }
        }
    }
}
finally {
    Remove-TestDatabase -OperationalDatabase $operationalDatabase
}

$databaseGone = Invoke-AdminSql -Database $operationalDatabase -Sql "SELECT count(*) FROM pg_database WHERE datname = '$TestDatabase';"
if ($databaseGone -eq "0") {
    Add-Pass "RLS test database was removed"
}
else {
    Add-Fail "RLS test database was removed" $databaseGone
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
    Write-Host "$($failures.Count) RLS test(s) failed."
    exit 1
}

Write-Host ""
Write-Host "All RLS tests passed."
