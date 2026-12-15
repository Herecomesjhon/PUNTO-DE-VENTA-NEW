# Sube .exe y .apk a GitHub Releases (tag apps-v1).
# Requisitos: gh auth login  +  archivos en descargas/
#
# Uso (PowerShell):
#   .\scripts\publicar-release-instaladores.ps1

$ErrorActionPreference = 'Stop'
$raiz = Split-Path (Split-Path $PSScriptRoot -Parent) -ErrorAction SilentlyContinue
if (-not $raiz) { $raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path }
# Script vive en repo/scripts → raíz = padre
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$gh = "$env:ProgramFiles\GitHub CLI\gh.exe"
if (-not (Test-Path $gh)) { $gh = 'gh' }

$exe = Join-Path $raiz 'descargas\iPaletitas-Setup.exe'
$apk = Join-Path $raiz 'descargas\iPaletitas.apk'
if (-not (Test-Path $exe)) { throw "Falta $exe — corre npm run publicar:descargas" }
if (-not (Test-Path $apk)) { throw "Falta $apk — corre npm run publicar:descargas" }

Write-Host "Repo raíz: $raiz"
Write-Host "Subiendo a release apps-v1…"

Push-Location $raiz
try {
  $existente = & $gh release view apps-v1 2>$null
  if ($LASTEXITCODE -eq 0) {
    Write-Host 'Release apps-v1 ya existe — actualizando assets…'
    & $gh release upload apps-v1 $exe $apk --clobber
  } else {
    & $gh release create apps-v1 $exe $apk `
      --title 'Instaladores iPaletitas' `
      --notes 'Instaladores Windows (.exe) y Android (.apk) para la pantalla Descargar app.'
  }
  if ($LASTEXITCODE -ne 0) { throw 'gh release falló. ¿Corriste gh auth login?' }
  Write-Host 'Listo:'
  Write-Host '  https://github.com/Herecomesjhon/PUNTO-DE-VENTA-NEW/releases/download/apps-v1/iPaletitas-Setup.exe'
  Write-Host '  https://github.com/Herecomesjhon/PUNTO-DE-VENTA-NEW/releases/download/apps-v1/iPaletitas.apk'
} finally {
  Pop-Location
}
