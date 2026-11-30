<#
Instala os pacotes MiniMax Plugin gerados na pasta de plugins do MiniMax Code.

O build precisa ter rodado antes (node scripts/build-plugins.mjs).
A pasta do plugin leva o nome do manifesto: o MiniMax Code exige que casem.

Uso: pwsh -NoProfile -File scripts/install-plugins.ps1
#>
[CmdletBinding()]
param(
  [string]$Target = 'C:/Users/ECUNHA/.minimax/plugins'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$built = Join-Path $root 'plugins'

if (-not (Test-Path -LiteralPath $built)) {
  throw ("Pasta de build ausente: " + $built + " (rode node scripts/build-plugins.mjs antes).")
}

New-Item -ItemType Directory -Force -Path $Target | Out-Null

foreach ($dir in Get-ChildItem -LiteralPath $built -Directory) {
  $manifestPath = Join-Path (Join-Path $dir.FullName '.minimax-plugin') 'plugin.json'
  if (-not (Test-Path -LiteralPath $manifestPath)) {
    Write-Warning ("pacote sem manifesto: " + $dir.Name)
    continue
  }
  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  $destination = Join-Path $Target $manifest.name
  if (Test-Path -LiteralPath $destination) {
    Get-ChildItem -LiteralPath $destination -Force | ForEach-Object {
      Remove-Item -LiteralPath $_.FullName -Recurse -Force
    }
  } else {
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
  }
  Get-ChildItem -LiteralPath $dir.FullName -Force | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $destination $_.Name) -Recurse -Force
  }
  Write-Output ("instalado: " + $manifest.name + " -> " + $destination)
}
