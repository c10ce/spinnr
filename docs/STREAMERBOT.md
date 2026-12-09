# Spinnr + Streamer.bot

Spinnr connects to Streamer.bot's WebSocket server as a client, so it works in both directions:

- **Spinnr → Streamer.bot:** when the wheel lands, Spinnr runs a Streamer.bot action (default name `Spinnr Winner`) and passes the result in as arguments.
- **Streamer.bot → Spinnr:** a Streamer.bot action sends a small JSON command (`spin`, `addEntry`, …) with `CPH.WebsocketBroadcastJson`, and Spinnr carries it out.

## 1. Connect

1. In Streamer.bot: **Servers/Clients → WebSocket Server**. Make sure it's running and note the port. If authentication is on, note the password too.
2. In Spinnr: **Settings → Streamer.bot**. Tick **Connect to Streamer.bot**, then set the port and password.
3. The status line should turn green and say **Connected**.

## 2. Announce the winner in chat (no code)

1. **Actions → Add** → name it `Spinnr Winner`. It must match **Winner action** in Spinnr's settings.
2. **Add Sub-Action → Twitch → Chat → Send Message**:
   `🎉 %spinnrWinner% won the %spinnrWheel% wheel!`
3. Back in Spinnr, click **Send test winner**. The message should appear in chat with "Test Winner" as the name.

Arguments Spinnr passes to the action:

| Argument | Value |
|---|---|
| `spinnrWinner` | The winning entry's label |
| `spinnrWheel` | The wheel's name |
| `spinnrKind` | `win`, or `eliminated` for the optional eliminated action |
| `spinnrRemaining` | How many entries are still on the wheel |
| `spinnrWinnerId` | The entry's internal id |
| `spinnrTest` | `True` only when sent by the **Send test winner** button |

Optionally, set **Eliminated action** (runs for each entry knocked out in elimination mode) and **Spin start action** in Spinnr's settings, then build those actions the same way.

## 3. Chat and channel points → Spinnr

Each of these is an action with one **Core → C# → Execute C# Code** sub-action. After pasting the code, click **Find Refs**, then **Save and Compile**.

### `!join`: add the chatter to the wheel

Trigger: **Core → Commands → Command**, `!join`.

```csharp
using System;
using Newtonsoft.Json;

public class CPHInline
{
    public bool Execute()
    {
        string user;
        if (!CPH.TryGetArg("user", out user) || string.IsNullOrEmpty(user)) return false;

        var command = new
        {
            spinnr = "addEntry",
            label = user,
            unique = true          // a second !join from the same person is ignored
            // , wheel = "Giveaway"   // uncomment to add to a specific wheel by name
        };
        CPH.WebsocketBroadcastJson(JsonConvert.SerializeObject(command));
        return true;
    }
}
```

### `!spin`: spin the wheel (mods only)

Trigger: **Core → Commands → Command**, `!spin`, with permissions limited to moderators. To let viewers spin with channel points instead, use a **Twitch → Channel Reward → Reward Redemption** trigger on the same action.

```csharp
using System;

public class CPHInline
{
    public bool Execute()
    {
        // Add ,\"wheel\":\"Giveaway\" inside the braces to spin a specific wheel.
        CPH.WebsocketBroadcastJson("{\"spinnr\":\"spin\"}");
        return true;
    }
}
```

## Command reference

Send any of these with `CPH.WebsocketBroadcastJson(...)`. `wheel` is optional on all of them; it's a wheel name (any capitalization) or id, and defaults to the active wheel.

| Command | Fields |
|---|---|
| `{"spinnr":"spin"}` | Spins (switching to `wheel` first if given). Ignored if already spinning. |
| `{"spinnr":"addEntry","label":"Bob"}` | Optional `weight` (number) and `unique` (true = skip duplicates; re-adds someone who was removed). |
| `{"spinnr":"removeEntry","label":"Bob"}` | Deletes the entry with that label. |
| `{"spinnr":"selectWheel","wheel":"Giveaway"}` | Switches the active wheel. |
| `{"spinnr":"restoreEntries"}` | Puts removed and eliminated entries back on the wheel. |

Spinnr's **Settings → Streamer.bot** shows the last few commands it received and actions it ran, including errors (for example, `addEntry Bob: already on the wheel`).

## Troubleshooting

- **"Can't reach Streamer.bot"**: the WebSocket server isn't running, or the host or port is wrong.
- **"Wrong Streamer.bot password"**: fix the password, then click **Reconnect**.
- **Test winner does nothing in chat**: check that the action name matches exactly and that the action is enabled.
- **`!join` / `!spin` do nothing**: check that the command and action are enabled and the code was compiled. Spinnr's activity list shows whether the command arrived.
