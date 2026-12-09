import { defineConfig } from "vite";

const host = process.env.TAURI_DEV_HOST;

// Settings follow the Tauri v2 Vite template.
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  // Shared by the app and the overlay page from the same build, so an OBS browser source still
  // running an older overlay can tell it's out of date and reload.
  define: { __BUILD_ID__: JSON.stringify(String(Date.now())) },
  build: {
    target: "es2022",
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    rollupOptions: {
      // The app window, plus the OBS overlay page served by the Rust side.
      input: { main: "index.html", overlay: "overlay.html" },
    },
  },
});
