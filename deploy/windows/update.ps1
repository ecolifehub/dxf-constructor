# Yeni versiyanı quraşdırır: GitHub-dan çəkir, ayrıca qovluğa build edir, xidməti yenidən başladır.
#   powershell -ExecutionPolicy Bypass -File C:\DxfConstructor\deploy\windows\update.ps1
#
# Build alınmasa köhnə versiya dayanmadan işləyir. Yeni versiya cavab verməsə əvvəlki
# dist və commit avtomatik qaytarılır.

. "$PSScriptRoot\_common.ps1"
Assert-Admin
Set-Location $Root

$dist = Join-Path $Root 'dist'
$distNew = Join-Path $Root 'dist-new'
$distPrev = Join-Path $Root 'dist-prev'

function Restore-Code([string]$sha) {
  Write-Warn2 "Kod əvvəlki versiyaya qaytarılır ($sha)"
  & git reset --hard $sha | Out-Null
  & npm ci --no-audit --no-fund | Out-Null
}

$prevSha = (& git rev-parse HEAD).Trim()

Write-Step 'Kod (git pull)'
Invoke-Git pull --ff-only
Write-Ok (& git log -1 --format='%h %s')

Write-Step 'Asılılıqlar və build (sayt bu müddətdə işləyir)'
& npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Restore-Code $prevSha; Fail 'npm ci alınmadı: köhnə versiya işləyir.' }
if (Test-Path $distNew) { Remove-Item $distNew -Recurse -Force }
& npx vite build --outDir dist-new
if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $distNew 'index.html'))) {
  Restore-Code $prevSha
  Fail 'Build alınmadı: köhnə versiya işləyir.'
}

Write-Step 'Keçid'
& $Nssm stop $ServiceName | Out-Null
try {
  if (Test-Path $distPrev) { Remove-Item $distPrev -Recurse -Force }
  Rename-Item $dist 'dist-prev'
  Rename-Item $distNew 'dist'
} catch {
  # Keçid yarımçıq qalsa sayt dayanmış qalmasın: köhnə versiya geri qaytarılıb başladılır.
  if (-not (Test-Path $dist) -and (Test-Path $distPrev)) { Rename-Item $distPrev 'dist' }
  & $Nssm start $ServiceName | Out-Null
  Restore-Code $prevSha
  Fail "Keçid alınmadı: $($_.Exception.Message). Köhnə versiya işləyir."
}
& $Nssm start $ServiceName | Out-Null

if (Test-Site) {
  Write-Ok 'Yeni versiya işləyir'
  exit 0
}

Write-Warn2 'Yeni versiya cavab vermir: əvvəlki versiya qaytarılır'
& $Nssm stop $ServiceName | Out-Null
Remove-Item $dist -Recurse -Force
Rename-Item $distPrev 'dist'
Restore-Code $prevSha
& $Nssm start $ServiceName | Out-Null
if (Test-Site) { Fail 'Yeniləmə alınmadı: əvvəlki versiya qaytarıldı və işləyir.' }
Fail "Əvvəlki versiya da cavab vermir. Loga baxın: $LogDir\server.log"
