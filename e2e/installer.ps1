# Clicks through the installer like a person, takes a picture of every page and opens the app at the end.
# Usage: e2e/installer.ps1 <setup.exe> <folder for the pictures>     (it really installs the app)
param([string]$Setup, [string]$Shots)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class Win {
  public delegate bool Each(IntPtr h, IntPtr l);
  public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Each c, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each c, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);
  static string Text(IntPtr h) { var s = new StringBuilder(2000); GetWindowText(h, s, 2000); return s.ToString(); }
  static string Class(IntPtr h) { var s = new StringBuilder(200); GetClassName(h, s, 200); return s.ToString(); }
  public static IntPtr Dialog(string title) { var a = IntPtr.Zero; EnumWindows((h, l) => { if (IsWindowVisible(h) && Class(h) == "#32770" && Text(h).Contains(title)) { a = h; return false; } return true; }, IntPtr.Zero); return a; }
  public static bool Shows(IntPtr p, string text) { var a = false; EnumChildWindows(p, (h, l) => { if (IsWindowVisible(h) && Text(h).Contains(text)) a = true; return !a; }, IntPtr.Zero); return a; }
  public static string All(IntPtr p) { var s = new StringBuilder(); EnumChildWindows(p, (h, l) => { if (IsWindowVisible(h)) s.AppendLine(Class(h) + ": " + Text(h)); return true; }, IntPtr.Zero); return s.ToString(); }
}
'@
New-Item -ItemType Directory -Force $Shots | Out-Null
$window = [IntPtr]::Zero
function Shot($name) {
  [Win]::SetForegroundWindow($window) | Out-Null; Start-Sleep -Milliseconds 600
  $r = New-Object Win+RECT; [Win]::GetWindowRect($window, [ref]$r) | Out-Null
  $b = New-Object Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
  [Drawing.Graphics]::FromImage($b).CopyFromScreen($r.L, $r.T, 0, 0, $b.Size)
  $b.Save((Join-Path (Resolve-Path $Shots) "$name.png"))
  # In the log too, to see it without downloading the artifact.
  $m = New-Object IO.MemoryStream; $b.Save($m, [Drawing.Imaging.ImageFormat]::Png)
  Write-Host "::group::picture $name"; Write-Host "PICTURE $name $([Convert]::ToBase64String($m.ToArray()))"; Write-Host '::endgroup::'
}
function Wait($what, $check, $seconds = 20) {
  foreach ($i in 1..($seconds * 4)) { $r = & $check; if ($r) { return $r }; Start-Sleep -Milliseconds 250 }
  if ($window -ne [IntPtr]::Zero) { Shot 'failure'; Write-Host ([Win]::All($window)) }
  throw "Did not show up: $what"
}
function Click-Next {
  [Win]::SetForegroundWindow($window) | Out-Null; Start-Sleep -Milliseconds 200
  $r = New-Object Win+RECT; [Win]::GetWindowRect([Win]::GetDlgItem($window, 1), [ref]$r) | Out-Null
  [Win]::SetCursorPos([int](($r.L + $r.R) / 2), [int](($r.T + $r.B) / 2)) | Out-Null; Start-Sleep -Milliseconds 100
  [Win]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 60; [Win]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
}

Start-Process $Setup
$window = Wait 'the installer window' { $h = [Win]::Dialog('ATC-Helper'); if ($h -ne [IntPtr]::Zero) { $h } }
Wait 'the welcome page' { [Win]::Shows($window, 'Your IVAO session, in order') } | Out-Null
Shot '1-welcome'
Click-Next
Wait 'the progress page' { -not [Win]::Shows($window, 'Your IVAO session, in order') } | Out-Null
Shot '2-installing'
Wait 'the last page' { [Win]::Shows($window, 'Ready to control') } 120 | Out-Null
Shot '3-finish'
if (Get-Process 'ATC-Helper' -ErrorAction SilentlyContinue) { throw 'The app opened before the last page' }
Click-Next
Wait 'the app' { Get-Process 'ATC-Helper' -ErrorAction SilentlyContinue } | Out-Null
Write-Host 'The installer went through and opened the app'
