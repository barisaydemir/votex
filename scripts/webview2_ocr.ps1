# webview2_ocr.ps1 — PNG'den metni Windows OCR ile okur (salt-okunur).
#
# Neden: görüntüyü sohbete eklemek yerine metin kanıtı üretir; izin istemi
# görünmüşse "izin ver"/"engelle" satırları OCR çıktısında görünür. Görüntü siyahsa
# (PrintWindow DirectComposition'ı çizemezse) OCR boş döner — o zaman ölçüm
# "ölçülemedi" kalır, uydurulmaz.
#
# Kullanım:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/webview2_ocr.ps1 \
#     -InFile <png> [-Language en-US]

param(
  [Parameter(Mandatory = $true)][string]$InFile,
  [string]$Language = "",
  [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Runtime.WindowsRuntime

[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null
[Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime] | Out-Null

# AsTask(IAsyncOperation<TResult>) genel yöntemi: ilk aday tam budur (WinRT
# tür adları/FullName boş dönebilir — adla eşleştirme güvenilmez).
$asTaskGeneric = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq "AsTask" -and $_.IsGenericMethodDefinition -and
  $_.GetParameters().Count -eq 1
})[0]

if ($null -eq $asTaskGeneric) { throw "AsTask adayı yok" }
function Await($operation, $resultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
  $task = $asTask.Invoke($null, @($operation))
  $task.Wait(-1) | Out-Null
  $task.Result
}

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($InFile)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
try {
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
} finally {
  $stream.Dispose()
}

$engine = $null
if ($Language) {
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage(
    (New-Object Windows.Globalization.Language $Language))
}
if ($null -eq $engine) {
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
}
if ($null -eq $engine) { throw "OCR motoru yok (dil paketi kurulu değil)" }

$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$lines = @()
foreach ($line in $result.Lines) {
  $words = @($line.Words | ForEach-Object { [string]$_.Text })
  $lines += [pscustomobject]@{
    text = ($words -join " ")
    x    = [int]$line.Words[0].BoundingRect.X
    y    = [int]$line.Words[0].BoundingRect.Y
  }
}

$payload = [pscustomobject]@{
  file        = $InFile
  engine      = $engine.RecognizerLanguage.LanguageTag
  lineCount   = @($lines).Count
  lines       = $lines
}
$json = $payload | ConvertTo-Json -Depth 6
if ($OutFile) {
  # BOM YAZMA: Node okuyucusu düz UTF-8 bekler.
  $dir = Split-Path -Parent $OutFile
  if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($OutFile, $json, $utf8)
  Write-Output ("ocr " + @($lines).Count + " satır -> " + $OutFile)
} else {
  $json
}
