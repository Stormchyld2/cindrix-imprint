import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import { mount, unmount, tick, flushSync } from "svelte";

// A fake filesystem behind the Tauri commands: exercises the real App save pipeline
// (CodeMirror edit -> drafts -> saveCurrent/saveAll -> save_source) and compares exact disk content.
const fs = new Map<string, string>();
const calls: { cmd: string; args: any }[] = [];
let extChanged: string[] = [];
let swapped = false;
const book = {
  schemaVersion: 1, id: "t", title: "Test", css: "book.css",
  sections: [
    { path: "manuscript/chapters/01-introduction.md", type: "chapter", title: "Introduction" },
    { path: "manuscript/chapters/02-next.md", type: "chapter", title: "Next" },
  ],
};
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args: any = {}) => {
    calls.push({ cmd, args });
    switch (cmd) {
      case "load_library": return null;
      case "set_unsaved": return null;
      case "create_book":
        { const secs = swapped ? [...book.sections].reverse() : book.sections; return { book: { ...book, sections: secs }, drafts: secs.map((s) => fs.get(s.path)), stylesheet: fs.get("book.css"), root: "/b", manifest: "{}" }; }
      case "save_source": {
        if (fs.get(args.path) !== args.expected) throw "changed on disk";
        fs.set(args.path, args.content);
        return { path: "/b/" + args.path, bytes: args.content.length };
      }
      case "external_changes": return extChanged.filter((p) => args.known.some((k: any) => k.path === p));
      case "reload_source": return fs.get(args.path);
      default: return null;
    }
  },
}));

// JSDOM has no layout engine. Supply only missing Range geometry for CodeMirror;
// real geometry remains covered by the native WebView2 checks.
if (!Range.prototype.getClientRects) Object.defineProperty(Range.prototype, "getClientRects", {
  configurable: true, value: () => Object.assign([], { item: () => null }),
});
if (!Range.prototype.getBoundingClientRect) Object.defineProperty(Range.prototype, "getBoundingClientRect", {
  configurable: true, value: () => new DOMRect(),
});
let app: any;
beforeEach(() => {
  fs.clear(); calls.length = 0; extChanged = []; swapped = false;
  fs.set(book.sections[0].path, "# Introduction\n\nOriginal.\n");
  fs.set(book.sections[1].path, "# Next\r\n\r\nCRLF file.\r\n");
  fs.set("book.css", "body{}\n");
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(() => { if (app) unmount(app); app = null; });

function views() {
  return [...document.querySelectorAll<HTMLElement>(".cm-content")].map((el) => EditorView.findFromDOM(el.closest(".cm-editor") as HTMLElement)!);
}

async function openFake() {
  const { default: App } = await import("../src/App.svelte");
  app = mount(App, { target: document.getElementById("root")! });
  await tick();
  (document.querySelector(".action-grid button") as HTMLButtonElement).click();
  await tick();
  const title = document.querySelector<HTMLInputElement>(".new-book input[required]")!;
  title.value = "Test"; title.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
  document.querySelector<HTMLButtonElement>(".new-book button[type=submit]")!.click();
  await new Promise((r) => setTimeout(r, 30));
  await tick();
}

test("Ctrl+S saves only the current document, shows dirty dots, and an outside edit blocks the save", async () => {
  await openFake();
  const vs = views();
  vs[0].dispatch({ changes: { from: 0, insert: "X" } });
  vs[1].dispatch({ changes: { from: 0, insert: "Y" } });
  await tick(); flushSync();
  expect(document.querySelectorAll(".nav-row .dirty-dot").length).toBe(2);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 30));
  expect(fs.get(book.sections[0].path)).toBe("X# Introduction\n\nOriginal.\n");
  expect(fs.get(book.sections[1].path)).toBe("# Next\r\n\r\nCRLF file.\r\n"); // untouched
  await tick();
  expect(document.querySelectorAll(".nav-row .dirty-dot").length).toBe(1);
  // another program changes the file the user also edited
  fs.set(book.sections[1].path, "outside edit");
  const before = fs.get(book.sections[1].path);
  document.querySelectorAll<HTMLButtonElement>(".nav-row .tree")[1].click();
  await tick();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 30));
  await tick();
  expect(fs.get(book.sections[1].path)).toBe(before);
  expect(document.querySelector(".app-status")!.textContent).toContain("changed on disk");
  expect(document.querySelector(".banner.error")!.textContent).toContain("02-next.md");
}, 60000);

test("a modified document reaches disk exactly, and Save All keeps CRLF", async () => {
  
  const { default: App } = await import("../src/App.svelte");
  
  app = mount(App, { target: document.getElementById("root")! });
  await tick();
  // open the book through the Create flow with the fake backend
  (document.querySelector(".action-grid button") as HTMLButtonElement).click(); // New book
  await tick();
  const title = document.querySelector<HTMLInputElement>(".new-book input[required]")!;
  title.value = "Test"; title.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
  document.querySelector<HTMLButtonElement>(".new-book button[type=submit]")!.click();
  await new Promise((r) => setTimeout(r, 30));
  await tick();
  const vs = views();
  expect(vs.length).toBeGreaterThanOrEqual(2);
  // edit introduction
  vs[0].dispatch({ changes: { from: vs[0].state.doc.length, insert: "New text.\n" } });
  vs[1].dispatch({ changes: { from: vs[1].state.doc.length, insert: "More.\n" } });
  await tick(); flushSync();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, shiftKey: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 30));
  expect(fs.get(book.sections[0].path)).toBe("# Introduction\n\nOriginal.\nNew text.\n");
  expect(fs.get(book.sections[1].path)).toBe("# Next\r\n\r\nCRLF file.\r\nMore.\r\n");
  expect(document.querySelector(".app-status")!.textContent).toContain("/b/");
}, 60000);

test("an outside change is reported for the right chapter after reordering, and never overwrites unsaved edits", async () => {
  swapped = true; // chapter order in the book: Next, Introduction
  await openFake();
  const vs = views();
  // 1. a clean chapter changed outside: reloaded and named correctly
  fs.set(book.sections[0].path, "# Introduction\n\nEdited in VS Code.\n");
  extChanged = [book.sections[0].path];
  window.dispatchEvent(new Event("focus"));
  await new Promise((r) => setTimeout(r, 50)); await tick();
  expect(document.querySelector(".app-status")!.textContent).toContain("Introduction changed outside Imprint and was reloaded");
  expect(document.querySelector(".app-status")!.textContent).not.toContain("Next changed");
  expect(vs[1].state.doc.toString()).toContain("Edited in VS Code.");
  // 2. a dirty chapter changed outside: kept, conflict banner, disk untouched
  vs[0].dispatch({ changes: { from: 0, insert: "MINE " } });
  await tick(); flushSync();
  fs.set(book.sections[1].path, "outside again");
  extChanged = [book.sections[1].path];
  window.dispatchEvent(new Event("focus"));
  await new Promise((r) => setTimeout(r, 50)); await tick();
  expect(vs[0].state.doc.toString().startsWith("MINE ")).toBe(true);
  expect(document.querySelector(".banner.error")!.textContent).toContain("02-next.md");
  expect(fs.get(book.sections[1].path)).toBe("outside again");
}, 60000);
