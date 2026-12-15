# webview2_window_dump.ps1 — WebView2 penceresinin GÖRÜNÜR arayüz kanıtı (salt-okunur).
#
# Ne yapar: verilen süreç kimliği için (1) UIAutomation ağacını, (2) Win32 üst/alt
# pencerelerini, (3) sistemdeki görünür üst pencereleri toplar ve `OutDir/dump.json`a
# yazar. Hiçbir girdi/odak değişikliği yapmaz (tıklama, tuş, SetForegroundWindow YOK).
#
# Kullanım:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/webview2_window_dump.ps1 \
#     -ProcessId <pid> -OutDir <klasör>
#
# Sınır: UIA ağacı WebView2 içeriğini göstermezse bu dosya bunu `uiaNodes` sayısıyla
# söyler — "istem yok" hükmü ancak içerik görünürken (uiaContentSeen) kurulur.

param(
  [Parameter(Mandatory = $true)][int]$ProcessId,
  [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class VxWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  public static string Text(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
  public static string Class(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }
  public static string Rect(IntPtr h) {
    RECT r;
    if (!GetWindowRect(h, out r)) return "";
    return r.Left + "," + r.Top + "," + (r.Right - r.Left) + "x" + (r.Bottom - r.Top);
  }

  public static List<object> Tops(uint pid) {
    var list = new List<object>();
    EnumWindows((h, l) => {
      uint p;
      GetWindowThreadProcessId(h, out p);
      if (pid == 0 || p == pid) {
        list.Add(new {
          hwnd = h.ToInt64(),
          pid = p,
          text = Text(h),
          cls = Class(h),
          visible = IsWindowVisible(h),
          rect = Rect(h)
        });
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }

  public static List<object> Children(IntPtr parent) {
    var list = new List<object>();
    EnumChildWindows(parent, (h, l) => {
      list.Add(new {
        hwnd = h.ToInt64(),
        text = Text(h),
        cls = Class(h),
        visible = IsWindowVisible(h),
        rect = Rect(h)
      });
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
$uia = New-Object System.Collections.ArrayList
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $ProcessId)
$uiaTops = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)

$stack = New-Object System.Collections.Stack
foreach ($top in $uiaTops) { $stack.Push(@($top, 0)) }
while ($stack.Count -gt 0 -and $uia.Count -lt 900) {
  $pair = $stack.Pop()
  $el = $pair[0]
  $depth = [int]$pair[1]
  if ($null -eq $el) { continue }
  $name = ""
  $cls = ""
  $autoId = ""
  $type = ""
  $offscreen = $null
  try { $name = [string]$el.Current.Name } catch { }
  try { $cls = [string]$el.Current.ClassName } catch { }
  try { $autoId = [string]$el.Current.AutomationId } catch { }
  try { $type = [string]$el.Current.ControlType.ProgrammaticName } catch { }
  try { $offscreen = [bool]$el.Current.IsOffscreen } catch { }
  $uia.Add([pscustomobject]@{
    depth         = $depth
    name          = $name
    cls           = $cls
    automationId  = $autoId
    type          = $type
    offscreen     = $offscreen
  }) | Out-Null
  if ($depth -ge 9) { continue }
  $child = $walker.GetFirstChild($el)
  while ($null -ne $child) {
    $stack.Push(@($child, $depth + 1))
    $child = $walker.GetNextSibling($child)
  }
}

$winTops = [VxWin]::Tops([uint32]$ProcessId)
$winAll = [VxWin]::Tops([uint32]0)
$winChildren = @()
foreach ($w in $winTops) {
  $winChildren += [VxWin]::Children([IntPtr]$w.hwnd)
}

$payload = [pscustomobject]@{
  at           = (Get-Date).ToString("o")
  processId    = $ProcessId
  uiaNodeCount = $uia.Count
  uiaTops      = $uiaTops.Count
  uia          = $uia
  winTops      = $winTops
  winChildren  = $winChildren
  winAll       = $winAll
}

$outFile = Join-Path $OutDir "dump.json"
# BOM YAZMA: Node/Python okuyucusu düz UTF-8 bekler (PowerShell 5.1 UTF8 BOM ekler).
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($outFile, ($payload | ConvertTo-Json -Depth 8), $utf8)
Write-Output ("uia nodes: " + $uia.Count + " · uia tops: " + $uiaTops.Count + " · win tops: " + $winTops.Count + " · dosya: " + $outFile)
