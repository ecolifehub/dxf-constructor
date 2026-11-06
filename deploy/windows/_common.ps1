# install.ps1 və update.ps1 üçün ortaq parametrlər və köməkçi funksiyalar.

# Kəsilməyən xətalar (məs. Rename-Item) skripti dayandırsın, köhnə versiya yeni kimi göstərilməsin.
$ErrorActionPreference = 'Stop'

$Root = 'C:\DxfConstructor'
$RepoUrl = 'https://github.com/ecolifehub/dxf-constructor.git'
$ServiceName = 'EcolifeDxf'
$Port = 8081
$LogDir = Join-Path $Root 'logs'
$DataDir = Join-Path $Root 'data'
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

# LocalService hesabında "nssm stop" Node-u dayandıra bilmir və xidmət Stop Pending-də ilişir.
# Ona görə Node prosesi birbaşa bağlanır: NSSM onu 5 saniyəyə özü yenidən başladır.
function Restart-App {
  $service = Get-CimInstance Win32_Service -Filter "Name='$ServiceName'"
  if (-not $service) { Fail "$ServiceName xidməti tapılmadı." }
  if ($service.State -ne 'Running') { Fail "Xidmət vəziyyəti: $($service.State). Əvvəlcə onu bərpa edin." }
  $node = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($service.ProcessId)" | Where-Object { $_.Name -eq 'node.exe' }
  if (-not $node) { Fail 'Node prosesi tapılmadı.' }
  Stop-Process -Id $node.ProcessId -Force
  Wait-Process -Id $node.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
}

# Xidməti ilişmədən silmək üçün: bütün proses ağacı bağlanır.
function Remove-AppService {
  $service = Get-CimInstance Win32_Service -Filter "Name='$ServiceName'"
  if (-not $service) { return }
  if ($service.ProcessId) { & taskkill /PID $service.ProcessId /T /F | Out-Null }
  Start-Sleep -Seconds 2
  & $Nssm remove $ServiceName confirm | Out-Null
  Start-Sleep -Seconds 2
}

# /healthz 200 qaytarırsa server işləyir və build yerindədir.
function Test-Site([int]$tries = 15) {
  for ($i = 0; $i -lt $tries; $i++) {
    try {
      if ((Invoke-WebRequest "http://127.0.0.1:$Port/healthz" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200) { return $true }
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  return $false
}
