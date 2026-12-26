# Builds MarketPOS Windows installer signed as SONER DURAN.
# Uses certs/soner-duran-codesign.pfx + .csc-password, or existing CSC_* env vars.
# Commercial .pfx: set CSC_LINK / CSC_KEY_PASSWORD before running.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$PfxPath = Join-Path $Root "certs\soner-duran-codesign.pfx"
$PassPath = Join-Path $Root "certs\.csc-password"

if (-not $env:CSC_LINK -and -not $env:WIN_CSC_LINK) {
  if (-not (Test-Path $PfxPath)) {
    Write-Host "Certificate missing - creating..."
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "create-codesign-cert.ps1")
  }
  if (-not (Test-Path $PfxPath)) {
    throw "PFX not found: $PfxPath"
  }
  $env:CSC_LINK = $PfxPath
}

if (-not $env:CSC_KEY_PASSWORD -and -not $env:WIN_CSC_KEY_PASSWORD) {
  if (Test-Path $PassPath) {
    $env:CSC_KEY_PASSWORD = (Get-Content -Path $PassPath -Raw).Trim()
  } else {
    throw "CSC_KEY_PASSWORD missing. Create certs/.csc-password or set env var."
  }
}

Write-Host "Publisher: SONER DURAN"
Write-Host "CSC_LINK : $env:CSC_LINK"
Write-Host "Vite build + electron-builder (signed)..."

npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx electron-builder --win --x64
exit $LASTEXITCODE
