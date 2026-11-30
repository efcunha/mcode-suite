<#
Copia o codigo-fonte dos plugins de origem para dentro deste repositorio.

A origem e' somente leitura: nada e' alterado no repositorio de origem. A copia
e' feita arquivo a arquivo (sem -Recurse na escrita) para respeitar a politica
de seguranca local.

Uso: pwsh -NoProfile -File scripts/sync-sources.ps1 -Source <pasta-de-origem>
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)]
  [string]$Source,

  [string]$Target = (Join-Path (Split-Path -Parent $PSScriptRoot) 'packages'),
  [string[]]$Packages = @('sql', 'redis', 'docker', 'code-security')
)

$ErrorActionPreference = 'Stop'

$excludedDirs = @('node_modules', 'lib', '.code-security', '.git', 'dist', 'build')
$excludedFiles = @(
  'package-lock.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'cordis.patch.yml',
  'build-client.mjs', 'build-updates.mjs', 'localize-updates.mjs'
)

foreach ($pkg in $Packages) {
  $from = Join-Path $Source $pkg
  if (-not (Test-Path -LiteralPath $from)) {
    Write-Warning ("pacote ausente na origem: " + $from)
    continue
  }
  $copied = 0
  Get-ChildItem -LiteralPath $from -Recurse -File -Force | ForEach-Object {
    $relative = $_.FullName.Substring($from.Length).TrimStart('\')
    $segments = $relative -split '\\'
    if ($segments | Where-Object { $excludedDirs -contains $_ }) { return }
    if ($excludedFiles -contains $_.Name) { return }
    $destination = Join-Path (Join-Path $Target $pkg) $relative
    $parent = Split-Path -Parent $destination
    if (-not (Test-Path -LiteralPath $parent)) {
      New-Item -ItemType Directory -Force -Path $parent | Out-Null
    }
    Copy-Item -LiteralPath $_.FullName -Destination $destination -Force
    $copied++
  }
  Write-Output ("{0}: {1} arquivos copiados" -f $pkg, $copied)
}
