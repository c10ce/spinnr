# Spinnr

A customizable prize wheel that runs as a standalone desktop app (Tauri), built to plug into stream tooling like Streamer.bot later.

## Features

- **Fair spins**: the winner is picked first with `crypto.getRandomValues`, and the wheel is then animated to land on it.
- **Weighted entries** (`Bob *3`), shown either as bigger slices or as equal slices with the odds hidden.
- **After a win**: ask (keep / remove / respin), always keep, or always remove. **Elimination mode** spins until one entry is left.
- **Sound**: a click every time a slice passes the pointer, with pitch that follows the wheel's speed, plus spin-start and winner sounds. The built-in sounds are synthesized; you can upload your own for any slot. Entries can have their own win sound. Optional text-to-speech announcement.
- **Look**: 7 themes, per-entry colours and images, center logo, 3 pointer styles, and transparent or chroma-key background for OBS.
- **Lists**: multiple saved wheels, bulk text editing, import of .txt/.csv/.json, export to JSON, shuffle, sort, enable/disable, and undo (Ctrl+Z).
- **History**: per-wheel spin log with win counts and CSV export.

Keys: **Space** spin · **H** hide panel · **F** fullscreen · **Ctrl+Z** undo · **Esc** close popup.

## Develop

```powershell
npm install
npm run dev        # browser at http://localhost:1420
npm test           # unit tests (spin landing math, weights, parsing)
npm run tauri dev  # desktop window (needs Rust, see below)
npm run tauri build  # installer in src-tauri/target/release/bundle
```

The desktop build needs [Rust](https://rustup.rs) and the Microsoft C++ Build Tools ("Desktop development with C++"). WebView2 already ships with Windows 11.

## Layout

```
src/core/       data model, store (localStorage + undo), assets (IndexedDB), RNG, bus
src/wheel/      geometry + spin planning (pure, tested), canvas renderer, WheelView animation
src/audio/      Web Audio engine: synthesized built-ins, custom files
src/ui/         app shell, entries/settings/history panels, winner popup, confetti
src/integrations/  Integration interface; future Streamer.bot / overlay / hotkey integrations
src-tauri/      Tauri v2 shell
```

## OBS overlay

While the desktop app is running, it serves a page with just the wheel and a winner banner at **http://127.0.0.1:4777/overlay**. Add it to OBS as a **Browser source** (1920×1080, or a square size like 1080×1080). The page replays every spin from the app exactly as it happened, and it updates live as you edit entries or switch wheels.

You can build the URL under **Settings → OBS overlay**, or add these parameters by hand:

| Param | Effect |
|---|---|
| `sound=1` | Play the wheel's sounds in the overlay. Tick "Control audio via OBS" on the source, and mute the app window with 🔊 so you don't hear them twice. |
| `banner=center` / `top` | Banner position (default `bottom`) |
| `hide=8` | Hide the banner after 8 seconds (by default it stays until you close the winner popup in the app) |
| `idle=hide` | Only show the wheel while it's in use; it fades out a few seconds after the banner goes away |

How it works: `src-tauri/src/overlay.rs` runs a small HTTP and WebSocket server, bound to 127.0.0.1 only. The app publishes messages to it with the `overlay_publish` command (`src/integrations/overlayBridge.ts`). Messages with a key are "sticky", so an overlay that reloads gets the current wheel and banner right away. The protocol is in `src/overlay/protocol.ts`. In `tauri dev`, `/overlay` redirects to the Vite dev server.

## Integrations

Everything outside the UI goes through the typed bus in `src/core/bus.ts`:

- Commands: `spin`, `addEntry`, `removeEntry`, `selectWheel`, `restoreEntries` (a wheel can be referenced by id or name)
- Events: `spin:start`, `spin:end` (winner and whether it was a win or an elimination), `wheel:selected`, `entries:changed`

You can try it from the devtools console: `await spinnr.bus.exec("spin", { wheel: "My first wheel" })`.

An integration implements `Integration` (`src/integrations/index.ts`) and is registered at startup. The OBS overlay bridge is the first one. Planned:

1. **Streamer.bot**: connect to its WebSocket server; run an action on `spin:end` with the winner as arguments; let Streamer.bot actions (chat commands, channel points) call `spin` and `addEntry`.
2. **Global hotkeys**: the Tauri global-shortcut plugin, so you can spin while a game has focus.

## Known limits (v1)

- Custom sounds and images are stored in the app's IndexedDB and aren't included in a wheel's JSON export.
- Exports use a browser-style download; a native save dialog (Tauri dialog plugin) would be better.
