<#
Prepara as imagens da marca usadas na documentacao.

Redimensiona os arquivos de exemplo da pasta de imagens do usuario e grava em
assets/ na raiz do repositorio, junto dos icones dos plugins.

Uso: pwsh -NoProfile -File scripts/prepare-images.ps1
#>
[CmdletBinding()]
param(
  [string]$Source = (Join-Path $env:USERPROFILE 'Imagens'),
  [string]$Target = (Join-Path (Split-Path -Parent $PSScriptRoot) 'assets')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function Save-ResizedPng {
  param(
    [Parameter(Mandatory)][string]$Source,
    [Parameter(Mandatory)][string]$Destination,
    [Parameter(Mandatory)][int]$MaxWidth
  )

  $image = [System.Drawing.Image]::FromFile($Source)
  try {
    $width = [Math]::Min($MaxWidth, $image.Width)
    $height = [int][Math]::Round($image.Height * ($width / $image.Width))
    $bitmap = New-Object System.Drawing.Bitmap $width, $height
    try {
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.Clear([System.Drawing.Color]::Transparent)
        $graphics.DrawImage($image, 0, 0, $width, $height)
      }
      finally { $graphics.Dispose() }
      $bitmap.Save($Destination, [System.Drawing.Imaging.ImageFormat]::Png)
    }
    finally { $bitmap.Dispose() }
    Write-Output ("{0} -> {1} ({2}x{3}, {4} KiB)" -f (Split-Path -Leaf $Source), (Split-Path -Leaf $Destination), $width, $height, [math]::Round((Get-Item $Destination).Length / 1KB))
  }
  finally { $image.Dispose() }
}

if (-not (Test-Path -LiteralPath $Source)) {
  throw ("Pasta de imagens nao encontrada: " + $Source)
}

New-Item -ItemType Directory -Force -Path $Target | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Target 'plugins') | Out-Null

$logo = Join-Path $Source 'Logo CloudPilot com Nuvem e Engrenagem.png'
$banner = Join-Path $Source 'banner_EF_Cunha_Startup.png'

if (Test-Path -LiteralPath $logo) {
  Save-ResizedPng -Source $logo -Destination (Join-Path $Target 'logo-cloudpilot.png') -MaxWidth 1200
}
else { Write-Warning ("logo nao encontrado: " + $logo) }

if (Test-Path -LiteralPath $banner) {
  Save-ResizedPng -Source $banner -Destination (Join-Path $Target 'banner-ef-cunha.png') -MaxWidth 1600
}
else { Write-Warning ("banner nao encontrado: " + $banner) }

$root = Split-Path -Parent $PSScriptRoot
foreach ($pkg in @('sql', 'redis', 'docker', 'code-security')) {
  $icon = Join-Path $root ('packages/' + $pkg + '/assets/plugin-icon.webp')
  if (Test-Path -LiteralPath $icon) {
    Copy-Item -LiteralPath $icon -Destination (Join-Path $Target ('plugins/' + $pkg + '.webp')) -Force
  }
}
Write-Output "icones dos plugins copiados para assets/plugins"
