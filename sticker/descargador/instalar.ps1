# Conecta el descargador de Python con la extension Mi Sticker Studio (Chrome y Edge).
# Vuelve a correrlo si mueves esta carpeta.
$ErrorActionPreference = "Stop"
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$nombre = "com.mistickerstudio.descargador"
$idExtension = "nejkamcolnkjikkihfjomilbdklfedhh"

Write-Host "== Mi Sticker Studio: instalando el descargador ==" -ForegroundColor Cyan
$py = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $py -or $py -like "*WindowsApps*") {
  # Busca un Python ya instalado para el usuario aunque no este en el PATH
  $py = Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe" -ErrorAction SilentlyContinue | Sort-Object { [int]($_.Directory.Name -replace '\D','') } -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $py) {
  Write-Host "No encontre Python. Instalandolo (puede tardar unos minutos)..." -ForegroundColor Yellow
  winget install --id Python.Python.3.12 -e --scope user --accept-source-agreements --accept-package-agreements
  $py = Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"
  if (-not (Test-Path $py)) { throw "No pude instalar Python solo. Instalalo desde python.org y vuelve a abrir instalar.bat" }
}
Write-Host "Python: $py"

Write-Host "Instalando o actualizando yt-dlp..."
& $py -m pip install -U yt-dlp --quiet
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue) -and -not (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -Filter ffmpeg.exe -ErrorAction SilentlyContinue | Select-Object -First 1)) {
  Write-Host "Instalando ffmpeg..."
  winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements
}

$bat = Join-Path $aqui "yt_host.bat"
[IO.File]::WriteAllText($bat, "@echo off`r`n`"$py`" -u `"%~dp0yt_host.py`" %*`r`n")

$json = Join-Path $aqui "$nombre.json"
$manifiesto = [ordered]@{
  name = $nombre
  description = "Descargador de Mi Sticker Studio"
  path = $bat
  type = "stdio"
  allowed_origins = @("chrome-extension://$idExtension/")
} | ConvertTo-Json
[IO.File]::WriteAllText($json, $manifiesto)

foreach ($clave in "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$nombre", "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$nombre") {
  New-Item -Path $clave -Value $json -Force | Out-Null
}
Write-Host ""
Write-Host "Listo. Recarga la extension en chrome://extensions y abre la pestana Descargar." -ForegroundColor Green
