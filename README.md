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

## Privacy and usage stats

Anonymous usage stats are **off until the user turns them on** (a first-run card, or Settings → Privacy). When on, the installed app sends only:

- that the app was opened, and its version number
- that a spin happened, and the wheel's size as a range (1-5, 6-10, 11-25, 26-50, 51+)
- that a wheel was created

Nothing else is sent: no wheel names, entries (often chatters' usernames), settings or IDs. Development builds only log what they would send.

Events go to Fathom (site `QZWWJPTK`) through `site/t.html`, served at `https://spinnr.c10ce.com/t.html`. The app only includes stats when built with `VITE_ANALYTICS_RELAY` set to that URL: the `ANALYTICS_RELAY` repository variable for GitHub builds, or `.env.production.local` (git-ignored) for local release builds. Without it there's no stats option at all, so forks and dev builds never report into the official site. The app loads that page in a hidden cross-origin frame and posts it event names, so Fathom's script never runs in the app's own page. The relay forwards only the events it lists; `src/integrations/analytics.test.ts` checks that list matches the app's.

## Website

`site/` is the static site for spinnr.c10ce.com: `index.html` (docs front page), `t.html` (analytics relay) and `icon.png`. The download links fetch the latest GitHub release and link its files directly (falling back to the releases page), so there's nothing to upload per version. In Fathom, add `spinnr.c10ce.com` to the site's allowed domains.

## Browser demo

`npm run build:web` builds the same app for the browser into `site/app/`, served at spinnr.c10ce.com/app/. The demo leaves out what needs the desktop app (the OBS overlay server, Streamer.bot, the `state.json` saves and usage stats), shows a banner pointing to the desktop app, and keeps wheels in that browser's storage. Rebuild and commit `site/app/` when releasing, so the demo matches the latest version.

## Releasing

GitHub Actions does the builds (`.github/workflows/`):

- **Checks** (`ci.yml`) type-checks and runs the tests on every push to `main` and every pull request.
- **Release** (`release.yml`) builds Windows (setup .exe, .msi), macOS (universal .dmg for Apple Silicon and Intel) and Linux (.AppImage, .deb, .rpm) in parallel, and uploads them all to one release.

To publish a version:

1. Bump `version` in both `package.json` and `src-tauri/tauri.conf.json` (the workflow refuses a tag that doesn't match), commit, and push.
2. Tag and push: `git tag v0.2.0` then `git push origin v0.2.0`.
3. When the workflow finishes, open the draft release on GitHub, check it, and click **Publish**.

To build installers without releasing, run **Release** by hand from the Actions tab; the installers are attached to the run as an artifact.

If you'd rather write the release yourself on GitHub, create it (published) for the tag, then run **Release** by hand with **Attach to release** set to that tag. It builds from the chosen branch and uploads the installers to your release without touching its notes. (Pushing the tag first instead makes the workflow create a draft; don't do both for the same tag.)

One-time setup: in the repository's **Settings → Secrets and variables → Actions → Variables**, add `ANALYTICS_RELAY` = `https://spinnr.c10ce.com/t.html`. Builds are unsigned for now: Windows shows an "unrecognised publisher" warning, and macOS needs **Open Anyway** in Privacy & Security the first time. A Windows code-signing certificate, or an Apple Developer ID for notarisation, would go in secrets later.

## Known limits (v1)

- Custom sounds and images are stored in the app's IndexedDB and aren't included in a wheel's JSON export.
- Exports use a browser-style download; a native save dialog (Tauri dialog plugin) would be better.
