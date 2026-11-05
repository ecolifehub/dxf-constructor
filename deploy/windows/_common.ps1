# install.ps1 və update.ps1 üçün ortaq parametrlər və köməkçi funksiyalar.

# Kəsilməyən xətalar (məs. Rename-Item) skripti dayandırsın, köhnə versiya yeni kimi göstərilməsin.
$ErrorActionPreference = 'Stop'

$Root = 'C:\DxfConstructor'
$RepoUrl = 'https://github.com/ecolifehub/dxf-constructor.git'
$ServiceName = 'EcolifeDxf'
$Port = 8081
$LogDir = Join-Path $Root 'logs'
$Nssm = Join-Path $Root 'bin\nssm.exe'

function Write-Step([string]$text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Write-Ok([string]$text) { Write-Host "  [OK] $text" -ForegroundColor Green }
function Write-Warn2([string]$text) { Write-Host "  [!]  $text" -ForegroundColor Yellow }
function Fail([string]$text) { Write-Host "  [X]  $text" -ForegroundColor Red; exit 1 }

function Assert-Admin {
  $identity = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
  if (-not $identity.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Fail 'PowerShell-i "Run as Administrator" ilə açın.'
  }
}

# Şəxsi repo üçün giriş gh CLI-dan götürülür (gh auth login aktiv hesabı).
function Invoke-Git {
  & git -c credential.helper= -c 'credential.helper=!gh auth git-credential' @args
  if ($LASTEXITCODE -ne 0) { Fail "git $($args -join ' ') alınmadı." }
}

# Ana səhifə və dərin marşrut 200 qaytarırsa sayt hazırdır.
function Test-Site([int]$tries = 15) {
  for ($i = 0; $i -lt $tries; $i++) {
    try {
      $home200 = (Invoke-WebRequest "http://127.0.0.1:$Port/" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200
      $route200 = (Invoke-WebRequest "http://127.0.0.1:$Port/users" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200
      if ($home200 -and $route200) { return $true }
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  return $false
}
