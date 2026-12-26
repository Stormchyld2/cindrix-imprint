# Drives the ASSEMBLED PRODUCTION executable (no validation hooks, no CDP) through Windows UI Automation:
# open the seeded book, press Export PDF, type a destination into the real native Save dialog, press Save,
# then inspect the PDF that appeared on disk. Usage: production-export-check.ps1 <exe> <library-source> <work-dir> <report>
param([string]$Exe, [string]$LibrarySource, [string]$Work, [string]$Report)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]
$failures = 0
function Log($m) { $m | Tee-Object -FilePath $Report -Append }
function Check($ok, $msg, $extra = '') { if ($ok) { Log "PASS $msg $extra" } else { $script:failures++; Log "FAIL $msg $extra" } }
function Dump($root, $label) {
  Log "--- UIA dump ($label) ---"
  try {
    $all = $root.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition); Log ("descendants: " + $all.Count); $i = 0
    foreach ($e in $all) { if ($i++ -ge 120) { break }; $c = $e.Current; Log ("  {0} | name='{1}' | id={2} | class={3} | fw={4}" -f $c.ControlType.ProgrammaticName, $c.Name, $c.AutomationId, $c.ClassName, $c.FrameworkId) }
    $kids = $AE::RootElement.FindAll($TS::Children, (New-Object System.Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $script:p.Id))); Log ("top-level windows of the process: " + $kids.Count)
    foreach ($k in $kids) { Log ("  top: name='{0}' class={1}" -f $k.Current.Name, $k.Current.ClassName) }
    Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'msedgewebview2' } | Select-Object -First 3 | ForEach-Object { Log ("  webview2 process args: " + ($_.CommandLine -replace '\s+', ' ').Substring(0, [Math]::Min(400, $_.CommandLine.Length))) }
  } catch { Log "dump failed: $_" }
}
function Wait-Element([scriptblock]$find, [int]$seconds, [string]$what) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) { try { $r = & $find; if ($r) { return $r } } catch { }; Start-Sleep -Milliseconds 500 }
  return $null
}
function Find-ByName($root, [string]$like, $type) {
  $all = $root.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($e in $all) { $c = $e.Current; if ($c.Name -like $like -and (($null -eq $type -and $e.GetCurrentPropertyValue($AE::IsInvokePatternAvailableProperty)) -or ($null -ne $type -and $c.ControlType -eq $type))) { return $e } }
  return $null
}
function Get-WebRoot($win, $handle) {
  foreach ($kv in [Hwnds]::Children($handle)) { if ($kv.Value -eq 'Chrome_RenderWidgetHostHWND') {
    [void][Hwnds]::SendMessage($kv.Key, 0x3D, [IntPtr]::Zero, [IntPtr]-4)   # WM_GETOBJECT / OBJID_CLIENT: tells Chromium an assistive technology is present
    [void][Hwnds]::SendMessage($kv.Key, 0x3D, [IntPtr]::Zero, [IntPtr]-25)  # UiaRootObjectId
    return $AE::FromHandle($kv.Key) } }
  return $null
}
function Press($el) { try { $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { $el.SetFocus(); [System.Windows.Forms.SendKeys]::SendWait(' ') } }
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Hwnds {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static List<KeyValuePair<IntPtr, string>> Children(IntPtr parent) {
    var r = new List<KeyValuePair<IntPtr, string>>();
    EnumChildWindows(parent, (h, l) => { var sb = new StringBuilder(256); GetClassName(h, sb, 256); r.Add(new KeyValuePair<IntPtr, string>(h, sb.ToString())); return true; }, IntPtr.Zero);
    return r;
  }
}
'@

# Production profile: seeded library remembered through the real settings file, nothing else.
$cfg = Join-Path $env:APPDATA 'com.cindrixgames.imprint'
$lib = Join-Path $Work 'library'
New-Item -ItemType Directory -Force $Work | Out-Null
Copy-Item $LibrarySource $lib -Recurse -Force
New-Item -ItemType Directory -Force $cfg | Out-Null
$settings = @{ libraryRoot = $lib } | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $cfg 'settings.json'), $settings, (New-Object Text.UTF8Encoding($false)))
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $Work 'webview'
Remove-Item Env:IMPRINT_CDP_PORT, Env:IMPRINT_VALIDATION_ROOT, Env:IMPRINT_VALIDATION_SEED -ErrorAction SilentlyContinue
# Test harness only: ask WebView2 to build its accessibility tree so UI Automation can see the page. The executable is not changed.
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--force-renderer-accessibility'
$p = Start-Process -FilePath $Exe -PassThru
try {
  $win = Wait-Element { $p.Refresh(); if ($p.MainWindowHandle -ne 0) { $AE::FromHandle($p.MainWindowHandle) } } 60 'main window'
  Log ('main window: ' + $win.Current.Name + ' class=' + $win.Current.ClassName)
  Check ($null -ne $win) 'production app shows its main window'
  if (-not $win) { throw 'no window' }
  Start-Sleep -Seconds 8
  Log ('child windows: ' + (([Hwnds]::Children($p.MainWindowHandle) | ForEach-Object { $_.Value }) -join ', '))
  $web = Wait-Element { $r = Get-WebRoot $win $p.MainWindowHandle; if ($r -and $r.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition).Count -gt 0) { $r } } 60 'web content'
  if ($web) { Log 'web content accessibility tree found'; $win = $web } else { Log 'web content accessibility tree NOT found' }
  $bookBtn = Wait-Element { Find-ByName $win '*Native Art*' $null } 90 'book'
  if (-not $bookBtn) { Dump $win 'library not found'; throw 'seeded book not listed' }
  Check $true 'production app lists the seeded book from the remembered library'
  Press $bookBtn
  $exportBtn = Wait-Element { Find-ByName $win 'Export PDF' ([System.Windows.Automation.ControlType]::Button) } 60 'export button'
  if (-not $exportBtn) { Dump $win 'export button not found'; throw 'Export PDF button not found' }
  Check $true 'the book opens and the Export PDF control is present'
  Start-Sleep -Seconds 3
  $dest = Join-Path $Work 'production-export.pdf'
  Remove-Item $dest -ErrorAction SilentlyContinue
  Press $exportBtn
  $dlg = Wait-Element {
    $d = $win.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ClassNameProperty, '#32770')))
    if (-not $d) { $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $p.Id); foreach ($w in $AE::RootElement.FindAll($TS::Children, $cond)) { if ($w.Current.ClassName -eq '#32770') { $d = $w; break } } }
    $d } 60 'save dialog'
  if (-not $dlg) { Dump $win 'no save dialog'; throw 'native Save dialog did not appear' }
  Check $true 'the real native Save dialog opens' $dlg.Current.Name
  $edit = Wait-Element {
    $cand = $dlg.FindAll($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)))
    foreach ($e in $cand) { if ($e.GetCurrentPropertyValue($AE::IsValuePatternAvailableProperty) -and -not $e.Current.IsReadOnly -and ($e.Current.AutomationId -eq '1001' -or $e.Current.Name -eq 'File name:')) { return $e } }
    foreach ($e in $cand) { if ($e.Current.AutomationId -ne 'System.ItemNameDisplay' -and $e.GetCurrentPropertyValue($AE::IsValuePatternAvailableProperty) -and -not $e.Current.IsReadOnly) { return $e } }
  } 15 'file name'
  if (-not $edit) { Dump $dlg 'dialog'; throw 'file name box not found' }
  Log ('file name box: name=' + $edit.Current.Name + ' id=' + $edit.Current.AutomationId)
  $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($dest)
  $save = $dlg.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, '1')))
  if (-not $save) { Dump $dlg 'dialog'; throw 'Save button not found' }
  Press $save
  $ok = Wait-Element { if ((Test-Path $dest) -and (Get-Item $dest).Length -gt 1000) { $true } } 180 'pdf'
  Check ([bool]$ok) 'production export writes the PDF to the chosen destination' $dest
  if ($ok) {
    Start-Sleep -Seconds 2
    $bytes = [IO.File]::ReadAllBytes($dest); $head = [Text.Encoding]::ASCII.GetString($bytes, 0, 5); $tail = [Text.Encoding]::ASCII.GetString($bytes, [Math]::Max(0, $bytes.Length - 1100), [Math]::Min(1100, $bytes.Length))
    Check ($head -eq '%PDF-' -and $tail.Contains('%%EOF')) 'the file is a complete PDF' "$($bytes.Length) bytes"
    $left = Get-ChildItem (Split-Path $dest) -Filter '*.imprint-export-*.tmp' -ErrorAction SilentlyContinue
    Check ($null -eq $left -or @($left).Count -eq 0) 'no temporary file is left behind'
    Check (-not $p.HasExited) 'the application is still running after the export'
  }
} catch { Log "ERROR $_"; $failures++ }
finally {
  if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'msedgewebview2|cindrix-imprint' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
if ($failures -gt 0) { Log "PRODUCTION EXPORT CHECK FAILED ($failures)"; exit 1 }
Log 'PRODUCTION EXPORT CHECK PASSED'; exit 0
