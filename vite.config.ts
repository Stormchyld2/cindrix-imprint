import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [svelte()],

  // Keep Rust compiler errors visible during `tauri dev`.
  clearScreen: false,

  server: {
    // Must match `build.devUrl` in src-tauri/tauri.conf.json.
    port: 1420,
    strictPort: true,
    host: host || "127.0.0.1",
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },

  // Vitest otherwise resolves Svelte's server build, which cannot mount.
  resolve: process.env.VITEST ? { conditions: ["browser"] } : undefined,

  build: { rollupOptions: { input: { main: "index.html", preview: "preview-frame.html", export: "export-frame.html" } } },

  test: {
    include: ["tests/**/*.test.ts"],
    environment: "jsdom",
  },
});
