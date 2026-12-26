# Creates a local Code Signing certificate for publisher "SONER DURAN"
# and exports certs/soner-duran-codesign.pfx (gitignored).
# Self-signed: reduces "unknown publisher" only on machines that trust the cert.
# For public distribution buy an Authenticode cert issued to "SONER DURAN".

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$CertDir = Join-Path $Root "certs"
$PfxPath = Join-Path $CertDir "soner-duran-codesign.pfx"
$PassPath = Join-Path $CertDir ".csc-password"
$Subject = "CN=SONER DURAN"

New-Item -ItemType Directory -Force -Path $CertDir | Out-Null

if (Test-Path $PfxPath) {
  Write-Host "Existing certificate: $PfxPath"
  Write-Host "Delete it and re-run to recreate."
  exit 0
}

$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 24
$rng.GetBytes($bytes)
$PasswordPlain = [Convert]::ToBase64String($bytes) -replace '[/+=]', 'A'
$SecurePass = ConvertTo-SecureString -String $PasswordPlain -Force -AsPlainText

Write-Host "Creating code signing certificate: $Subject"

$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject $Subject `
  -KeyAlgorithm RSA `
  -KeyLength 2048 `
  -HashAlgorithm SHA256 `
  -KeyExportPolicy Exportable `
  -KeyUsage DigitalSignature `
  -FriendlyName "MarketPOS Code Signing - SONER DURAN" `
  -NotAfter (Get-Date).AddYears(3) `
  -CertStoreLocation "Cert:\CurrentUser\My"

Export-PfxCertificate -Cert $cert -FilePath $PfxPath -Password $SecurePass | Out-Null
Set-Content -Path $PassPath -Value $PasswordPlain -NoNewline -Encoding ASCII

try {
  $store = New-Object System.Security.Cryptography.X509Certificates.X509Store("Root", "CurrentUser")
  $store.Open("ReadWrite")
  $store.Add($cert)
  $store.Close()
  Write-Host "Certificate added to CurrentUser Root store (this Windows user only)."
} catch {
  Write-Warning "Could not add Root trust (optional): $($_.Exception.Message)"
}

Write-Host ""
Write-Host "Ready:"
Write-Host "  PFX : $PfxPath"
Write-Host "  Pass: $PassPath  (gitignored)"
Write-Host ""
Write-Host "Signed installer: npm run electron:build:signed"
