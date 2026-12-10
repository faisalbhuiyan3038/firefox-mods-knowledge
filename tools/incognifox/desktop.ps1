# Win32 helpers for running a test Firefox without disturbing the person at the keyboard.
# Shared by incognifox (server.mjs) and the kit test harnesses (mods/kits/*/test/fx.mjs).
#   desktop.ps1 -Launch -Exe <path> -ArgLine "<args>" [-Desktop <name>]
#       Start Exe on a hidden desktop (a separate, never-shown Windows desktop: no window, no taskbar
#       icon, and nothing started there can take focus from the user). Prints the PID.
#   desktop.ps1 -Windows -ProcessId <pid> [-Desktop <name>]
#       Count visible windows of that process tree: on the hidden desktop, and on the user's desktop.
#   desktop.ps1 -Park -ProcessId <pid>
#       Move that process tree's windows on the user's desktop off every monitor (offscreen mode).
# Needs an interactive Windows session (the user's desktop). From SSH or a service, use headless mode.
param([switch]$Launch, [switch]$Windows, [switch]$Park, [int]$ProcessId, [string]$Exe, [string]$ArgLine = '', [string]$Desktop = 'fmk-hidden')
$ErrorActionPreference = 'Stop'
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class D {
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern IntPtr CreateDesktop(string name, IntPtr dev, IntPtr mode, int flags, uint access, IntPtr sa);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern IntPtr OpenDesktop(string name, int flags, bool inherit, uint access);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool GetUserObjectSecurity(IntPtr h, ref uint info, byte[] sd, uint len, out uint need);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetUserObjectSecurity(IntPtr h, ref uint info, byte[] sd);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumDesktopWindows(IntPtr d, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct SI {
    public int cb; public string reserved, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] public struct PI { public IntPtr proc, thread; public int pid, tid; }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref SI si, out PI pi);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  public const uint ALL = 0x01FF; // DESKTOP_ALL_ACCESS

  static int CountOn(IntPtr desk) {
    int n = 0;
    EnumDesktopWindows(desk, (h, l) => { if (IsWindowVisible(h)) n++; return true; }, IntPtr.Zero);
    return n;
  }

  // Done in C#: PowerShell's own calls overwrite the Win32 last-error before script code can read it.
  public static int Start(string desktop, string cmdLine) {
    IntPtr d = CreateDesktop(desktop, IntPtr.Zero, IntPtr.Zero, 0, ALL | 0x10000000, IntPtr.Zero);
    if (d == IntPtr.Zero) throw new Exception("CreateDesktop failed: " + Marshal.GetLastWin32Error());
    // A new desktop gets the creator's default DACL, which sandboxed child processes can't use.
    // Give it the same DACL and integrity label as the user's desktop.
    IntPtr def = OpenDesktop("Default", 0, false, 0x00020000 /*READ_CONTROL*/);
    if (def == IntPtr.Zero) throw new Exception("OpenDesktop(Default) failed: " + Marshal.GetLastWin32Error() + " (no interactive session? use headless mode)");
    uint info = 0x4 | 0x10, need; // DACL | LABEL
    GetUserObjectSecurity(def, ref info, null, 0, out need);
    var sd = new byte[need];
    if (!GetUserObjectSecurity(def, ref info, sd, need, out need)) throw new Exception("GetUserObjectSecurity failed: " + Marshal.GetLastWin32Error());
    CloseDesktop(def);
    if (!SetUserObjectSecurity(d, ref info, sd)) throw new Exception("SetUserObjectSecurity failed: " + Marshal.GetLastWin32Error());
    var si = new SI(); si.cb = Marshal.SizeOf(si); si.desktop = "WinSta0\\" + desktop;
    PI pi;
    if (!CreateProcess(null, new StringBuilder(cmdLine), IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, null, ref si, out pi))
      throw new Exception("CreateProcess failed: " + Marshal.GetLastWin32Error());
    CloseHandle(pi.proc); CloseHandle(pi.thread);
    // Firefox starts through a launcher process, so waiting for the first process to go idle isn't enough.
    // An empty desktop is destroyed when this script exits: hold it until Firefox has a window on it.
    for (int i = 0; i < 300 && CountOn(d) == 0; i++) System.Threading.Thread.Sleep(100);
    return pi.pid;
  }

  public static int[] Count(string desktop, uint[] pids) {
    var want = new HashSet<uint>(pids);
    int hidden = 0, user = 0;
    IntPtr d = OpenDesktop(desktop, 0, false, ALL);
    if (d != IntPtr.Zero) {
      EnumDesktopWindows(d, (h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (want.Contains(p) && IsWindowVisible(h)) hidden++; return true; }, IntPtr.Zero);
      CloseDesktop(d);
    }
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (want.Contains(p) && IsWindowVisible(h)) user++; return true; }, IntPtr.Zero);
    return new[] { hidden, user };
  }

  // Firefox refuses window bounds mostly off-screen, so move the top-level windows directly.
  public static int Park(uint[] pids) {
    var want = new HashSet<uint>(pids);
    int n = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p);
      if (want.Contains(p) && IsWindowVisible(h)) { SetWindowPos(h, IntPtr.Zero, -32000, -32000, 0, 0, 0x0001 | 0x0004 | 0x0010); n++; } // NOSIZE|NOZORDER|NOACTIVATE
      return true; }, IntPtr.Zero);
    return n;
  }
}
"@

# The process and all its descendants (Firefox's launcher, browser, content and GPU processes).
function Get-Tree([int]$Root) {
  $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId
  $ids = [System.Collections.Generic.List[uint32]]::new(); $ids.Add([uint32]$Root)
  for ($i = 0; $i -lt $ids.Count; $i++) { $all | Where-Object { $_.ParentProcessId -eq $ids[$i] } | ForEach-Object { $ids.Add([uint32]$_.ProcessId) } }
  , $ids.ToArray()
}

if ($Launch) {
  # The desktop outlives this script as long as something runs on it.
  [D]::Start($Desktop, "`"$Exe`" $ArgLine")
} elseif ($Windows) {
  $c = [D]::Count($Desktop, (Get-Tree $ProcessId)); "hidden=$($c[0]) user=$($c[1])"
} elseif ($Park) {
  [D]::Park((Get-Tree $ProcessId))
} else { Get-Content $PSCommandPath -TotalCount 10 | Select-Object -Skip 1 }
