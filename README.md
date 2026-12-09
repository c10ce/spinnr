# Spinnr

A customizable prize wheel that runs as a standalone desktop app (Tauri), with an OBS overlay and Streamer.bot integration.

## Features

- **Fair spins**: the winner is picked first with `crypto.getRandomValues`, and the wheel is then animated to land on it.
- **Weighted entries** (`Bob *3`), shown either as bigger slices or as equal slices with the odds hidden.
- **After a win**: ask (keep / remove / respin), always keep, or always remove. **Elimination mode** spins until one entry is left.
- **Sound**: a click every time a slice passes the pointer, with pitch that follows the wheel's speed, plus spin-start and winner sounds. The built-in sounds are synthesized; you can upload your own for any slot. Entries can have their own win sound. Optional text-to-speech announcement.
- **Look**: 9 themes (including Christmas and Winter), per-entry colours and images (optionally image-only on the wheel), long labels that wrap to two lines, shrink or cut off, center logo, 3 pointer styles, and transparent or chroma-key background for OBS.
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
src/integrations/  Integration interface, OBS overlay bridge, Streamer.bot client
src/overlay/    OBS browser-source page and its message protocol
src-tauri/      Tauri v2 shell
```

## OBS overlay

While the desktop app is running, it serves a page with just the wheel and a winner banner at **http://127.0.0.1:4777/overlay**. Add it to OBS as a **Browser source** (1920×1080, or a square size like 1080×1080). The page replays every spin from the app exactly as it happened, and it updates live as you edit entries or switch wheels.

Set the options under **Settings → OBS overlay**. Open overlays update right away, so you don't need to change the URL in OBS. To give one source different options, add URL parameters; they override the app's settings:

| Param | Effect |
|---|---|
| `sound=1` / `0` | Play the wheel's sounds in the overlay. Tick "Control audio via OBS" on the source, and mute the app window with 🔊 so you don't hear them twice. |
| `banner=bottom` / `center` / `top` | Banner position |
| `hide=8` | Hide the banner after 8 seconds (`0` = until you close the winner popup in the app) |
| `idle=hide` / `show` | Only show the wheel while it's in use |

How it works: `src-tauri/src/overlay.rs` runs a small HTTP and WebSocket server, bound to 127.0.0.1 only. The app publishes messages to it with the `overlay_publish` command (`src/integrations/overlayBridge.ts`). Messages with a key are "sticky", so an overlay that reloads gets the current wheel and banner right away. The protocol is in `src/overlay/protocol.ts`. In `tauri dev`, `/overlay` redirects to the Vite dev server.

## Integrations

Everything outside the UI goes through the typed bus in `src/core/bus.ts`:

- Commands: `spin`, `addEntry`, `removeEntry`, `selectWheel`, `restoreEntries` (a wheel can be referenced by id or name)
- Events: `spin:start`, `spin:end` (winner and whether it was a win or an elimination), `wheel:selected`, `entries:changed`

You can try it from the devtools console: `await spinnr.bus.exec("spin", { wheel: "My first wheel" })`.

An integration implements `Integration` (`src/integrations/index.ts`) and is registered at startup. Built so far: the OBS overlay bridge, and **Streamer.bot** (winner → action, chat and channel points → spin and `!join`; setup in [docs/STREAMERBOT.md](docs/STREAMERBOT.md)). Planned:

1. **Global hotkeys**: the Tauri global-shortcut plugin, so you can spin while a game has focus.

## Known limits (v1)

- Custom sounds and images are stored in the app's IndexedDB and aren't included in a wheel's JSON export.
- Exports use a browser-style download; a native save dialog (Tauri dialog plugin) would be better.
