import { defineConfig } from "vite";

const host = process.env.TAURI_DEV_HOST;

// Settings follow the Tauri v2 Vite template.
export default defineConfig(({ mode }) => {
  // `vite build --mode web` (npm run build:web) makes the browser demo in site/app.
  const web = mode === "web";
  return {
    clearScreen: false,
    server: {
      port: 1420,
      strictPort: true,
      host: host || false,
      hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
      watch: { ignored: ["**/src-tauri/**"] },
    },
    envPrefix: ["VITE_", "TAURI_ENV_*"],
    define: {
      // Shared by the app and the overlay page from the same build, so an OBS browser source
      // still running an older overlay can tell it's out of date and reload.
      __BUILD_ID__: JSON.stringify(String(Date.now())),
      __WEB_DEMO__: JSON.stringify(web),
    },
    // The demo is served from spinnr.c10ce.com/app/, so its asset paths are relative.
    base: web ? "./" : "/",
    build: {
      target: "es2022",
      sourcemap: !!process.env.TAURI_ENV_DEBUG,
      outDir: web ? "site/app" : "dist",
      emptyOutDir: true,
      rollupOptions: {
        // The app window, plus the OBS overlay page served by the Rust side (desktop only).
        input: web ? { main: "index.html" } : { main: "index.html", overlay: "overlay.html" },
      },
    },
  };
});
