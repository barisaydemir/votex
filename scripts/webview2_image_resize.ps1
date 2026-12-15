# webview2_image_resize.ps1 — PNG'yi küçültür (görsel okuma sınırı için).
#
# Kullanım:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/webview2_image_resize.ps1 \
#     -InFile <png> -OutFile <png> -MaxWidth 900

param(
  [Parameter(Mandatory = $true)][string]$InFile,
  [Parameter(Mandatory = $true)][string]$OutFile,
  [int]$MaxWidth = 900
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$source = [System.Drawing.Image]::FromFile($InFile)
try {
  $scale = [Math]::Min(1.0, $MaxWidth / [double]$source.Width)
  $width = [Math]::Max(1, [int][Math]::Round($source.Width * $scale))
  $height = [Math]::Max(1, [int][Math]::Round($source.Height * $scale))
  $bitmap = New-Object System.Drawing.Bitmap $width, $height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.DrawImage($source, 0, 0, $width, $height)
  } finally {
    $graphics.Dispose()
  }
  $dir = Split-Path -Parent $OutFile
  if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $bitmap.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  Write-Output ("resized " + $source.Width + "x" + $source.Height + " -> " + $width + "x" + $height + " -> " + $OutFile)
} finally {
  $source.Dispose()
}
