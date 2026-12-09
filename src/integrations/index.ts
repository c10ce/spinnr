import type { Bus } from "../core/bus";

/**
 * An integration connects Spinnr to the outside world through the bus only:
 * it calls bus.exec(...) to drive the wheel and bus.on(...) to react to it.
 *
 * Built: overlayBridge (OBS browser source). Planned:
 *  - streamerbot: connect to Streamer.bot's WebSocket server, run an action on
 *    "spin:end" with the winner as arguments, and accept spin/addEntry from
 *    Streamer.bot actions (chat commands, channel points).
 *  - hotkeys: Tauri global-shortcut plugin to spin while a game has focus.
 */
export interface Integration {
  id: string;
  name: string;
  start(bus: Bus): void | Promise<void>;
  stop(): void | Promise<void>;
}

const registry: Integration[] = [];

export function registerIntegration(i: Integration): void {
  registry.push(i);
}

export async function startIntegrations(bus: Bus): Promise<void> {
  for (const i of registry) {
    try {
      await i.start(bus);
    } catch (e) {
      console.error(`Integration ${i.id} failed to start`, e);
    }
  }
}
