import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// Regression for "TypeError: Cannot read properties of null (reading 'insertRule')" in the Windows app.
// Cause: Tauri adds a nonce/hash to `style-src` when a page carries inline styles, which makes WebView2 ignore 'unsafe-inline';
// the <style> elements Paged.js creates then have no sheet. These checks keep the configuration that avoids it.
const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as { app: { security: { csp: string; dangerousDisableAssetCspModification?: string[] } } };
test("Tauri does not add nonces or hashes to style-src", () => {
  expect(conf.app.security.dangerousDisableAssetCspModification).toContain("style-src");
  expect(conf.app.security.csp).toMatch(/style-src[^;]*'unsafe-inline'/);
});
test("the preview frame page has no inline style or script for Tauri to hash", () => {
  const html = readFileSync("preview-frame.html", "utf8");
  expect(html).not.toMatch(/<style[\s>]/i);
  expect(html).not.toMatch(/\sstyle=/i);
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
});
test("the frame reports a blocked style sheet in plain words", () => {
  const code = readFileSync("src/preview/frame.ts", "utf8");
  expect(code).toContain("probe.sheet");
  expect(code).toContain("Content Security Policy");
});
