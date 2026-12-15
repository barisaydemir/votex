# webview2_window_capture.ps1 — uygulama penceresinin KENDİ yüzeyini yakalar.
#
# `PrintWindow` + `PW_RENDERFULLCONTENT` (2) pencereyi örtülü olsa da kendi
# yüzeyinden çizer (ekran kopyası DEĞİL); `-Mode screen` yalnız GDI ekran kopyası
# dener (o zaman üstteki pencere sızabilir — ölçüm için PrintWindow önce gelir).
#
# Kullanım:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/webview2_window_capture.ps1 \
#     -ProcessId <pid> -OutFile <png> [-Mode print|screen]
#
# Sınır: WebView2 DirectComposition yüzeyini `PrintWindow` siyah çizebilir; o zaman
# dosya siyah/boş çıkar ve ölçüm "ölçülemedi" kalır (ekran kopyasıyla kandırma yok).

param(
  [Parameter(Mandatory = $true)][int]$ProcessId,
  [Parameter(Mandatory = $true)][string]$OutFile,
  [ValidateSet("print", "screen")][string]$Mode = "print",
  # Pencere simge durumunda (rect -32000,-32000) açıldıysa geri yükle: kanıt için
  # tam boy gerekir. Yalnız bu betiğin yakalayacağı pencereye dokunur (girdi yok).
  [switch]$Restore,
  # Kanıt için pencere genişliği/yüksekliği (0 = dokunma): üst şerit dar
  # pencerede kırpılıyor, çip metni tam görünmüyor.
  [int]$Width = 0,
  [int]$Height = 0
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class VxCap {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  public static IntPtr MainWindow(uint pid) {
    IntPtr best = IntPtr.Zero;
    long bestArea = 0;
    EnumWindows((h, l) => {
      uint p;
      GetWindowThreadProcessId(h, out p);
      if (p != pid || !IsWindowVisible(h)) return true;
      RECT r;
      if (!GetWindowRect(h, out r)) return true;
      long area = (long)(r.Right - r.Left) * (r.Bottom - r.Top);
      if (area <= bestArea) return true;
      best = h;
      bestArea = area;
      return true;
    }, IntPtr.Zero);
    return best;
  }

  public static int[] RectOf(IntPtr h) {
    RECT r;
    if (!GetWindowRect(h, out r)) return null;
    return new int[] { r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top };
  }
}
"@

$hwnd = [VxCap]::MainWindow([uint32]$ProcessId)
if ($hwnd -eq [IntPtr]::Zero) { throw "görünür ana pencere yok (pid $ProcessId)" }
if ($Restore) {
  # SW_RESTORE=9 — simge durumundaki pencereyi eski boyutuna döndürür.
  [void][VxCap]::ShowWindow($hwnd, 9)
  Start-Sleep -Milliseconds 600
}
if ($Width -gt 0 -and $Height -gt 0) {
  # SWP_NOMOVE(2) | SWP_NOZORDER(4): yalnız boyut değişir.
  [void][VxCap]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, $Width, $Height, 6)
  Start-Sleep -Milliseconds 900
}
$rect = [VxCap]::RectOf($hwnd)
$width = [int]$rect[2]
$height = [int]$rect[3]
if ($width -le 0 -or $height -le 0) { throw "pencere boyutu geçersiz: ${width}x${height}" }

$bitmap = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
if ($Mode -eq "print") {
  # Pencere KENDİ yüzeyinden çizilir (PW_RENDERFULLCONTENT=2): örtülü olsa da
  # doğru içerik gelir; siyah gelirse ölçüm "ölçülemedi" kalır.
  $hdc = $graphics.GetHdc()
  try {
    $ok = [VxCap]::PrintWindow($hwnd, $hdc, 2)
  } finally {
    $graphics.ReleaseHdc($hdc)
  }
} else {
  # Ekran kopyası: pencere örtülüyse başka pencere sızabilir — yalnız geri düşüş.
  $ok = $graphics.CopyFromScreen($rect[0], $rect[1], 0, 0, (New-Object System.Drawing.Size $width, $height))
}
$graphics.Dispose()
$dir = Split-Path -Parent $OutFile
if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$bitmap.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)
$bitmap.Dispose()
Write-Output ("captured " + $Mode + " " + $width + "x" + $height + " -> " + $OutFile + " (ok=" + $ok + ")")
