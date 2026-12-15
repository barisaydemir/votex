# cropImage.ps1 — PNG'den dikdörtgen kırpma (kanıt kırpıntıları için).
# Kullanım:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/cropImage.ps1 `
#     -In <png> -Out <png> -X 0 -Y 0 -W 1550 -H 120
param(
  [Parameter(Mandatory = $true)][string]$In,
  [Parameter(Mandatory = $true)][string]$Out,
  [Parameter(Mandatory = $true)][int]$X,
  [Parameter(Mandatory = $true)][int]$Y,
  [Parameter(Mandatory = $true)][int]$W,
  [Parameter(Mandatory = $true)][int]$H,
  [int]$Scale = 1
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile((Resolve-Path -LiteralPath $In).Path)
try {
  if ($X -lt 0 -or $Y -lt 0 -or $X + $W -gt $src.Width -or $Y + $H -gt $src.Height) {
    throw "kırpma dikdörtgeni görüntü dışında: ${W}x${H} @ ${X},${Y} (görüntü $($src.Width)x$($src.Height))"
  }
  $dst = New-Object System.Drawing.Bitmap ($W * $Scale), ($H * $Scale)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
  $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, ($W * $Scale), ($H * $Scale)), (New-Object System.Drawing.Rectangle $X, $Y, $W, $H), [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  $dst.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
  $dst.Dispose()
  Write-Output ("kırpıldı ${W}x${H} @ ${X},${Y} -> " + $Out)
} finally {
  $src.Dispose()
}
