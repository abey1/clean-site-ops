# Create a local development certificate for HTTPS on this computer and the LAN.
# The private key stays in infrastructure/local-https/certs and is not committed.

$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$certDir = Join-Path $PSScriptRoot "certs"
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

$lanAddresses = @(
  Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -like "192.168.*" -or $_.IPAddress -like "10.*" } |
    Select-Object -ExpandProperty IPAddress -Unique
)
if ($lanAddresses.Count -eq 0) {
  throw "No LAN IPv4 address was found. Connect to Wi-Fi and run this script again."
}

$altNames = @(
  "DNS.1 = localhost",
  "IP.1 = 127.0.0.1"
)
$index = 2
foreach ($address in $lanAddresses) {
  $altNames += "IP.$index = $address"
  $index += 1
}

$cnfPath = Join-Path $certDir "openssl.cnf"
@"
[req]
distinguished_name = req_distinguished_name
x509_extensions = v3_req
prompt = no

[req_distinguished_name]
CN = CleanProf local development

[v3_req]
subjectAltName = @alt_names
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt_names]
$($altNames -join "`n")
"@ | Set-Content -Path $cnfPath -Encoding ascii

$certMount = ($certDir -replace "\\", "/")
docker run --rm -v "${certMount}:/certs" alpine/openssl req -x509 -nodes -newkey rsa:2048 -days 825 `
  -keyout /certs/local-dev-key.pem `
  -out /certs/local-dev.pem `
  -config /certs/openssl.cnf
if ($LASTEXITCODE -ne 0) {
  throw "Certificate generation failed."
}

docker run --rm -v "${certMount}:/certs" alpine chmod 644 /certs/local-dev.pem /certs/local-dev-key.pem
if ($LASTEXITCODE -ne 0) {
  throw "Certificate permissions could not be set."
}

Write-Output "Wrote local HTTPS certificate for localhost, 127.0.0.1, and $($lanAddresses -join ', ')."
