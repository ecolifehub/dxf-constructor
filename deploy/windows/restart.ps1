# İlişmiş EcolifeDxf xidmətini məcburi bağlayıb yenidən başladır.
#   powershell -ExecutionPolicy Bypass -File deploy\windows\restart.ps1

. "$PSScriptRoot\_common.ps1"

# Nəticə fayla da yazılır ki, pəncərə bağlansa belə görünsün.
$sourceRoot = Split-Path (Split-Path $PSScriptRoot)
New-Item -ItemType Directory -Force -Path (Join-Path $sourceRoot 'logs') | Out-Null
Start-Transcript -Path (Join-Path $sourceRoot 'logs\restart.log') -Force | Out-Null

Assert-Admin

$service = Get-CimInstance Win32_Service -Filter "Name='$ServiceName'"
if (-not $service) { Fail "$ServiceName xidməti tapılmadı." }
Write-Ok "Vəziyyət: $($service.State), PID $($service.ProcessId)"

if ($service.ProcessId) {
  Write-Step 'Proses bağlanır'
  & taskkill /PID $service.ProcessId /T /F
  if ($LASTEXITCODE -ne 0) { Fail 'Proses bağlanmadı.' }
}

for ($i = 0; $i -lt 15; $i++) {
  if ((Get-Service -Name $ServiceName).Status -eq 'Stopped') { break }
  Start-Sleep -Seconds 1
}

Write-Step 'Xidmət başladılır'
Start-Service -Name $ServiceName
if (-not (Test-Site)) { Fail "Sayt cavab vermir. Loga baxın: $LogDir\server.log" }
Write-Ok 'Sayt işləyir'
