# Portable Windows test build

Extract the entire artifact, keeping engine/ beside blackbox-publisher.exe. Launch the EXE. Open a book, save changes, and render preview. Do not move the EXE away from its engine. Windows WebView2 is required. This internal test package is not a redistribution-cleared release; review third-party notices, source obligations and browser licenses before distribution. Offline clean-machine testing remains required.

The portable build copies the browser cached by Vivliostyle during its successful rendering test. The engine/browser-path.txt file identifies the executable relative to the engine folder; the runner supplies this explicit path to Vivliostyle. No Playwright installation is required.
