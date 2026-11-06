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
# LocalService hesabında NSSM proses ağacını bağlayanda ilişir; Node-un alt prosesi yoxdur.
& $Nssm set $ServiceName AppKillProcessTree 0 | Out-Null

Write-Step 'Xidmət yenidən başladılır'
Restart-App
if (-not (Test-Site)) { Fail "Sayt cavab vermir. Loga baxın: $LogDir\server.log" }
Write-Ok 'Sayt işləyir'
