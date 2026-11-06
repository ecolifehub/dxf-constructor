# DXF Constructor-u bu kompüterdə Windows xidməti kimi qurur (bir dəfə; təkrar işlətmək olar).
#   powershell -ExecutionPolicy Bypass -File deploy\windows\install.ps1
#
# Nə edir: repo-nu C:\DxfConstructor-a çəkir, build edir, EcolifeDxf xidmətini LocalService
# hesabı ilə qurur və 8081 portunu yalnız lokal alt şəbəkə üçün açır.

. "$PSScriptRoot\_common.ps1"

# Nəticə fayla da yazılır: pəncərə bağlansa belə harada dayandığı görünsün.
$sourceRoot = Split-Path (Split-Path $PSScriptRoot)
New-Item -ItemType Directory -Force -Path (Join-Path $sourceRoot 'logs') | Out-Null
Start-Transcript -Path (Join-Path $sourceRoot 'logs\install.log') -Force | Out-Null

Assert-Admin

foreach ($tool in 'git', 'gh', 'node', 'npm', 'nssm') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { Fail "$tool tapılmadı." }
}

Write-Step "Kod: $Root"
if (Test-Path (Join-Path $Root '.git')) {
  Set-Location $Root
  Invoke-Git pull --ff-only
} else {
  Invoke-Git clone $RepoUrl $Root
  Set-Location $Root
}
Write-Ok (& git log -1 --format='%h %s')

Write-Step 'Asılılıqlar və build'
& npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Fail 'npm ci alınmadı.' }
& npm run build
if ($LASTEXITCODE -ne 0) { Fail 'Build alınmadı.' }

Write-Step "Xidmət: $ServiceName"
New-Item -ItemType Directory -Force -Path $LogDir, (Split-Path $Nssm) | Out-Null
if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
  & $Nssm stop $ServiceName | Out-Null
  & $Nssm remove $ServiceName confirm | Out-Null
  Start-Sleep -Seconds 2
}
# LocalService istifadəçi profilindəki winget nüsxəsini oxuya bilmir, ona görə nssm.exe buraya köçürülür.
Copy-Item (Get-Command nssm).Source $Nssm -Force
& icacls $LogDir /grant '*S-1-5-19:(OI)(CI)M' | Out-Null
# users.txt açıq şifrələr saxlayır: oxumaq yalnız administratorlara, xidmətə və quraşdıran istifadəçiyə açıqdır.
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
& icacls $DataDir /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-19:(OI)(CI)M' "${env:USERNAME}:(OI)(CI)M" | Out-Null
if ($LASTEXITCODE -ne 0) { Fail 'data qovluğunun icazələri qurulmadı.' }
# İş qovluğundakı hesab və AI ayarları ilk quraşdırmada köçürülür; mövcud fayllara toxunulmur.
foreach ($file in 'users.txt', 'ai.env') {
  $source = Join-Path $sourceRoot "data\$file"
  $target = Join-Path $DataDir $file
  if ((Test-Path $source) -and -not (Test-Path $target)) {
    Copy-Item $source $target
    Write-Ok "$file köçürüldü"
  }
}
$node = (Get-Command node).Source

& $Nssm install $ServiceName $node 'deploy\windows\serve.mjs' | Out-Null
if ($LASTEXITCODE -ne 0) { Fail 'Xidmət yaradılmadı.' }
& $Nssm set $ServiceName AppDirectory $Root | Out-Null
& $Nssm set $ServiceName AppEnvironmentExtra "PORT=$Port" | Out-Null
& $Nssm set $ServiceName DisplayName 'Ecolife DXF Constructor' | Out-Null
& $Nssm set $ServiceName Description 'LightSpec DXF Constructor: statik veb tətbiq (dist)' | Out-Null
& $Nssm set $ServiceName ObjectName 'NT AUTHORITY\LocalService' '' | Out-Null
& $Nssm set $ServiceName Start SERVICE_AUTO_START | Out-Null
& $Nssm set $ServiceName AppExit Default Restart | Out-Null
& $Nssm set $ServiceName AppRestartDelay 5000 | Out-Null
& $Nssm set $ServiceName AppStdout (Join-Path $LogDir 'server.log') | Out-Null
& $Nssm set $ServiceName AppStderr (Join-Path $LogDir 'server.log') | Out-Null
& $Nssm set $ServiceName AppRotateFiles 1 | Out-Null
& $Nssm set $ServiceName AppRotateOnline 1 | Out-Null
& $Nssm set $ServiceName AppRotateBytes 10485760 | Out-Null
& $Nssm start $ServiceName | Out-Null
if (-not (Test-Site)) { Fail "Sayt cavab vermir. Loga baxın: $LogDir\server.log" }
Write-Ok 'Xidmət işləyir'

Write-Step 'Firewall'
# Ethernet profili Public ola bilər, ona görə qayda bütün profillərdə, amma yalnız LocalSubnet üçündür.
Get-NetFirewallRule -DisplayName 'Ecolife DXF Constructor' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName 'Ecolife DXF Constructor' -Direction Inbound -Protocol TCP -LocalPort $Port `
  -Action Allow -Profile Any -RemoteAddress LocalSubnet | Out-Null
Write-Ok "TCP ${Port}: yalnız lokal alt şəbəkə"

$ips = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notlike 'vEthernet*' } |
  Select-Object -ExpandProperty IPAddress
Write-Host "`nHazırdır:" -ForegroundColor Green
Write-Host "  Bu kompüterdə:    http://localhost:$Port"
foreach ($ip in $ips) { Write-Host "  Ofis şəbəkəsində: http://${ip}:$Port" }
Write-Host "`nHesabları bu fayla yazın: $DataDir\users.txt" -ForegroundColor Yellow
