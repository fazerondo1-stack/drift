const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { app } = require('electron');

const SCRIPT = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class DriftWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetWindowTextLength(IntPtr h);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
}
'@
$out = [Console]::Out
while ($true) {
  $full = 0
  try {
    $h = [DriftWin32]::GetForegroundWindow()
    if ($h -ne [IntPtr]::Zero -and [DriftWin32]::GetWindowTextLength($h) -gt 0 -and -not [DriftWin32]::IsZoomed($h)) {
      $r = New-Object DriftWin32+RECT
      [void][DriftWin32]::GetWindowRect($h, [ref]$r)
      $mi = New-Object DriftWin32+MONITORINFO
      $mi.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($mi)
      $mon = [DriftWin32]::MonitorFromWindow($h, 2)
      if ([DriftWin32]::GetMonitorInfo($mon, [ref]$mi)) {
        $mw = $mi.rcMonitor.Right - $mi.rcMonitor.Left
        $mh = $mi.rcMonitor.Bottom - $mi.rcMonitor.Top
        $ww = $r.Right - $r.Left
        $wh = $r.Bottom - $r.Top
        if (($ww -ge ($mw - 2)) -and ($wh -ge ($mh - 2))) { $full = 1 }
      }
    }
  } catch { $full = 0 }
  $out.WriteLine($full)
  $out.Flush()
  Start-Sleep -Milliseconds 1100
}
`;

class FullscreenWatcher {
  constructor(onChange) {
    this.onChange = onChange;
    this.proc = null;
    this.last = null;
    this.stopped = false;
  }

  start() {
    if (this.proc) return;
    const scriptPath = path.join(app.getPath('userData'), 'fullscreen-watch.ps1');
    try {
      fs.mkdirSync(path.dirname(scriptPath), { recursive: true });
      fs.writeFileSync(scriptPath, SCRIPT, 'utf8');
    } catch {
      return;
    }

    try {
      this.proc = spawn(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
    } catch {
      return;
    }

    this.proc.on('exit', () => {
      this.proc = null;
      if (!this.stopped) setTimeout(() => this.start(), 4000);
    });

    readline.createInterface({ input: this.proc.stdout }).on('line', (line) => {
      const value = line.trim() === '1';
      if (value !== this.last) {
        this.last = value;
        this.onChange(value);
      }
    });
  }

  stop() {
    this.stopped = true;
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {}
      this.proc = null;
    }
  }
}

module.exports = { FullscreenWatcher };
