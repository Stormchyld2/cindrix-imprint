# Cindrix Imprint, portable Windows build

This ZIP contains the application executable `cindrix-imprint.exe`. Extract it anywhere and run it. Nothing is installed.
It was produced by the "Windows build" GitHub workflow and has not been verified on a clean machine.

## Runtime dependencies

| Dependency | Status |
|---|---|
| Microsoft Edge WebView2 Runtime | **Required, not bundled.** Present on current Windows 11 and most updated Windows 10 systems. Missing-runtime behavior has not been verified. Decision D5 (bundle the offline installer or not) is open. |
| Microsoft Visual C++ runtime | Linked statically by Rust's default Windows target; no separate install expected. Not verified. |
| Node.js, Vivliostyle CLI, bundled browser | **Not included.** Not required for active Paged.js HTML preview. The legacy CLI is retired; PDF export uses the system WebView2 (see `docs/PDF-EXPORT.md`). |

## What is verified

- GitHub Actions run 51708023570 (windows-latest, commit b5411d5): checks and tests passed, the app built, the ZIP was extracted
  into a fresh folder and the executable was still running after 15 seconds with the window title "Cindrix Imprint".
- Not verified: actually using the app (editing, saving, creating books through native dialogs), offline use on a clean
  machine, and behaviour when WebView2 is missing.
- Native WebView2 validation run 51807816238 (acfa318): 11 assertions passed, including automatic rendering, live edits, refresh, source mapping, fit/zoom and preview restoration; zero native page or console errors. Existing PDF viewer is separate; PDF export is implemented on the PDF export branch (see `docs/PDF-EXPORT.md`). **This is a development build, not a publishing release.**

## Original portable packaging

The Blackbox implementation (node.exe, `engine/` folder, cached Chrome, `browser-path.txt`, reference PDF) is archived for
reference in `docs/inherited/blackbox-publisher-a931f3e/`. Bundling a browser again needs owner approval. Paged.js is the active HTML pagination engine.

## Portable artifact layout (remediation build)

The workflow uploads the assembled folder directly, with no ZIP inside it. GitHub wraps the artifact in one ZIP for download: extract it once and run `cindrix-imprint.exe`. The folder holds the exe, `README.md`, `BUILD-INFO.txt`, native validation evidence and `licenses/`. Validation uses a separate Cargo target directory and nondefault cdp-validation feature; production uses the normal configuration and target.
