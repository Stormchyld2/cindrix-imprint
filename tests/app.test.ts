import { flushSync, mount, unmount } from "svelte";
import { afterEach, expect, test } from "vitest";
import { version } from "../package.json";
import App from "../src/App.svelte";

let app: ReturnType<typeof mount> | undefined;

afterEach(async () => {
  if (app) await unmount(app);
  app = undefined;
});

test("the application shell mounts with the Cindrix Imprint identity", () => {
  app = mount(App, { target: document.body });
  flushSync();

  expect(document.querySelector("h1")?.textContent).toBe("Cindrix Imprint");
  expect(document.querySelector("header p")?.textContent).toBe("From Manuscript to Publication.");
  expect(document.querySelector("footer")?.textContent).toContain("Cindrix Games");
  expect(document.querySelector("footer")?.textContent).toContain(version);
});
