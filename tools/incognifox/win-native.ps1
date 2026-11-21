# Incognifox Windows helper: real OS-level input and screen capture of a Firefox window.
#   win-native.ps1 capture <pid> <out.png>
#   win-native.ps1 keys <pid> <holdMs> <vk,vk,...>      (modifier VKs first, main key last)
#   win-native.ps1 click <pid> <x,y> <left|right>      (x,y in window CSS px; scaled by DPI here)
# Brings the window to the foreground first, because both act on what is on screen.
param([string]$Cmd, [int]$ProcId, [string]$A, [string]$B)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Diagnostics;
public static class W {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
}
"@
# The browser window may belong to a child of the launched process; take the first with a window.
$procs = @(Get-Process -Id $ProcId -ErrorAction SilentlyContinue) + @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$ProcId" | ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue })
$p = $procs | Where-Object { $_ -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { $p = Get-Process firefox | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -eq (Get-Process -Id $ProcId).Path } | Select-Object -First 1 }
if (-not $p) { throw "No Firefox window found for process $ProcId" }
$h = $p.MainWindowHandle
[void][W]::ShowWindow($h, 9); [void][W]::SetForegroundWindow($h); Start-Sleep -Milliseconds 250

if ($Cmd -eq "capture") {
  $r = New-Object W+RECT
  # DWM extended frame bounds exclude the invisible resize border.
  if ([W]::DwmGetWindowAttribute($h, 9, [ref]$r, 16) -ne 0) { [void][W]::GetWindowRect($h, [ref]$r) }
  $w = $r.R - $r.L; $hh = $r.B - $r.T
  $bmp = New-Object System.Drawing.Bitmap $w, $hh
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
  $bmp.Save($A, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "$w x $hh"
} elseif ($Cmd -eq "keys") {
  $hold = [int]$A; $vks = $B.Split(",") | ForEach-Object { [byte][Convert]::ToInt32($_, 16) }
  foreach ($vk in $vks) { [W]::keybd_event($vk, 0, 0, [UIntPtr]::Zero) }
  Start-Sleep -Milliseconds ([Math]::Max(30, $hold))
  [array]::Reverse($vks)
  foreach ($vk in $vks) { [W]::keybd_event($vk, 0, 2, [UIntPtr]::Zero) }
  "sent"
} elseif ($Cmd -eq "click") {
  $r = New-Object W+RECT
  if ([W]::DwmGetWindowAttribute($h, 9, [ref]$r, 16) -ne 0) { [void][W]::GetWindowRect($h, [ref]$r) }
  $scale = [W]::GetDpiForWindow($h) / 96.0
  $xy = $A.Split(","); $x = [int]($r.L + [double]$xy[0] * $scale); $y = [int]($r.T + [double]$xy[1] * $scale)
  [void][W]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 60
  if ($B -eq "right") { [W]::mouse_event(0x08, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [W]::mouse_event(0x10, 0, 0, 0, [UIntPtr]::Zero) }
  else { [W]::mouse_event(0x02, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [W]::mouse_event(0x04, 0, 0, 0, [UIntPtr]::Zero) }
  "clicked $x,$y"
} else { throw "Unknown command $Cmd" }
