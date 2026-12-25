# Cindrix Imprint, portable Windows build

This ZIP contains the application executable `cindrix-imprint.exe`. Extract it anywhere and run it. Nothing is installed.
It was produced by the "Windows build" GitHub workflow and has not been verified on a clean machine.

## Runtime dependencies

| Dependency | Status |
|---|---|
| Microsoft Edge WebView2 Runtime | **Required, not bundled.** Present on current Windows 11 and most updated Windows 10 systems. Without it the window stays blank. Decision D5 (bundle the offline installer or not) is open. |
| Microsoft Visual C++ runtime | Linked statically by Rust's default Windows target; no separate install expected. Not verified. |
| Node.js, Vivliostyle CLI, bundled browser | **Not included.** The inherited PDF preview and export need them. The app shows "Engine Offline" and PDF export is unavailable. |

## What works in this package, as far as verified

Nothing has been verified on Windows. On Linux the same code builds, passes its tests, and starts. Book editing and file
handling are expected to work; PDF preview and export do not, because the engine is not packaged.

## Original portable packaging

The Blackbox implementation (node.exe, `engine/` folder, cached Chrome, `browser-path.txt`, reference PDF) is archived for
reference in `docs/inherited/blackbox-publisher-a931f3e/`. Bundling a browser again needs owner approval and the pagination
engine decision (D8, D9).
