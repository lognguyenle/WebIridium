# Connect WebIridium to Claude Code

WebIridium is a browser-based simulator for biochemical models written in
Antimony. The `webiridium-mcp` connector lets Claude Code read and edit the
model open in a WebIridium tab, change simulation settings, run simulations and
read the results. Changes still go through WebIridium's approval dialog.

**For people:** paste this into Claude Code and it does the setup for you:

> Set up WebIridium for me by following https://sys-bio.github.io/WebIridium/claude-code-setup.md

**For Claude Code:** follow the steps below in order. Run each command yourself
(the user approves it), explain briefly what you are doing, and stop at the
first step that needs the user.

**Never open WebIridium in a browser you control** (a built-in or in-app
browser, browser automation, or a headless browser). WebIridium keeps the
user's projects, settings and pairing code in the storage of the browser it
runs in, so a copy you open would be empty and separate from theirs, and the
connector would end up controlling the wrong tab. The user always opens
WebIridium in their own browser and pairs it themselves.

---

## Step 1: Check whether the connector is already installed

```sh
claude mcp get webiridium
```

- If it prints `Scope: User config`, `Status: ✔ Connected` and an
  `Environment:` line with
  `WEBIRIDIUM_BRIDGE_ORIGINS=https://lognguyenle.github.io`, the connector is
  installed. Skip to step 4.
- If it prints `Scope: User config` but that environment line is missing, it
  was installed without the development site's address. Remove it with
  `claude mcp remove webiridium -s user` and continue with step 2.
- If it prints a `Scope: Local config` or `Project config` entry, it only works
  in one folder. Remove it with the command it suggests (for example
  `claude mcp remove webiridium -s local`), then continue with step 2.
- If it says no server named `webiridium` was found, continue with step 2.

## Step 2: Check for Node.js 18 or later

```sh
node --version
```

The connector runs with Node.js. If the command is missing or prints a version
below `v18`, ask the user to install the LTS version from https://nodejs.org,
then open a new terminal and start this guide again. Do not install Node.js for
them.

## Step 3: Add the connector

```sh
claude mcp add webiridium --scope user -e WEBIRIDIUM_BRIDGE_ORIGINS=https://lognguyenle.github.io -- npx -y webiridium-mcp
```

`--scope user` makes it available in every folder, not just the current one.
`npx -y` downloads the connector from npm the first time and keeps it up to
date afterwards. `WEBIRIDIUM_BRIDGE_ORIGINS` also allows the development copy
of WebIridium at https://lognguyenle.github.io/WebIridium/, in addition to
https://sys-bio.github.io/WebIridium/ and `localhost`, which are always
allowed.

Then check it:

```sh
claude mcp get webiridium
```

It should show `Scope: User config` and the `WEBIRIDIUM_BRIDGE_ORIGINS` line.
The status may say it is still starting; that is fine.

If other Claude Code sessions were already running an older registration of
the connector, the new address only takes effect once they are closed. See
[Changed the connector's settings, but nothing
changed](#changed-the-connectors-settings-but-nothing-changed).

**Tell the user:** Claude Code loads new connectors when a session starts, so
they need to start a new Claude Code session (exit this one and run `claude`
again, or open a new session in the app). The WebIridium tools are not
available in this session yet. In the new session, they can say
"connect to WebIridium" to finish with step 4.

## Step 4: Pair the WebIridium tab

In a session where the connector is loaded, call the
`webiridium_connection_status` tool. If it says a tab is connected, you are
done.

Otherwise it replies with a pairing code and these steps for the user:

1. Open WebIridium at https://sys-bio.github.io/WebIridium/ (or the
   development copy at https://lognguyenle.github.io/WebIridium/)
2. Open the Chat panel, then Settings, and find **Connect to Claude Code**.
3. Paste the pairing code and click **Connect**. Leave the port at 7323.

Give the user the code and steps exactly as the tool returns them, and let
them do these steps in their own browser. Do not open WebIridium, click
Connect or type the code yourself in any browser. The tab
connects within a few seconds and remembers the code, so this is needed only
once per browser.

Call `webiridium_connection_status` again to confirm. When it is connected, the
WebIridium tools (such as `get_application_state` and `run_simulation`) are
available. A good first call is `get_application_state`.

---

## Troubleshooting

Always start with `webiridium_connection_status`; it says why a tab is not
connected.

| What the status says | What to do |
| --- | --- |
| A tab tried to connect with the wrong pairing code | In WebIridium, paste the code from the status reply and click **Try again**. |
| A page at some other address was turned away | Open WebIridium at https://sys-bio.github.io/WebIridium/ or at `localhost`. If the user deliberately runs a copy at another address, see [WebIridium at another address](#webiridium-at-another-address). |
| Another copy is running with a different pairing code | Some Claude Code config sets `WEBIRIDIUM_BRIDGE_TOKEN` differently. Run `claude mcp list` and make every `webiridium` entry use the same value, or none. |
| The connector is reconnecting | Wait a second and check again. This happens when another Claude Code session closes. |
| Only `webiridium_connection_status` is listed and the tab says "Waiting for Claude Code" | The browser cannot reach the connector. Check that nothing else uses port 7323, and that the browser allowed the page to access local network devices if it asked. |

### WebIridium at another address

The connector only accepts tabs from `https://sys-bio.github.io` and from
`localhost` or `127.0.0.1` on any port. To use a copy hosted somewhere else (a
fork on another GitHub Pages site, or a server on the local network), add its
address to `WEBIRIDIUM_BRIDGE_ORIGINS` when registering the connector:

```sh
claude mcp remove webiridium -s user
claude mcp add webiridium --scope user -e WEBIRIDIUM_BRIDGE_ORIGINS=https://lognguyenle.github.io,https://example.github.io -- npx -y webiridium-mcp
```

Keep `https://lognguyenle.github.io` in the list so the development copy still
works.

- The value is added to the default addresses; it does not replace them.
- Use the origin only: scheme, host and port if it is not the default, with
  no path and no trailing slash. For a site at
  `https://example.github.io/WebIridium/`, the origin is
  `https://example.github.io`. Separate several origins with commas.
- Anyone who can publish pages at an allowed origin could try to connect, so
  add only sites the user trusts. The pairing code is still required.
- The new setting does not apply until the connector restarts. See the next
  section.

### Changed the connector's settings, but nothing changed

Only the first copy of the connector to start listens on port 7323. Every other
copy (one per Claude Code session) passes its calls through that first one, and
that first copy keeps the settings it started with. So after re-registering the
connector with new settings (`WEBIRIDIUM_BRIDGE_ORIGINS`,
`WEBIRIDIUM_BRIDGE_PORT`, `WEBIRIDIUM_BRIDGE_TOKEN`), nothing changes until
every running copy has stopped and a new one starts.

To check which copy is listening and when it started:

- The last line of `webiridium_connection_status` shows the connector version
  and whether this session's copy is `listening` or `relaying through the
  running copy`.
- On Windows (PowerShell):

  ```powershell
  Get-NetTCPConnection -LocalPort 7323 -State Listen | ForEach-Object { Get-Process -Id $_.OwningProcess } | Select-Object Id, StartTime
  ```

- On macOS or Linux:

  ```sh
  lsof -nP -iTCP:7323 -sTCP:LISTEN
  ps -o pid=,lstart= -p <PID from lsof>
  ```

If that process started before the settings were changed, it is running the
old settings.

**To fix it:** tell the user which Claude Code sessions are running the
connector and ask them to close those sessions (or quit and reopen the Claude
app), then start a new session. **Do not end other processes yourself unless
the user explicitly says to**, and if they do, first make sure those sessions
are idle: ending the copy that owns the port interrupts every session sharing
it, and a call in progress may or may not have been applied. The WebIridium
tab reconnects by itself once a new copy is listening.

### Other notes

- Several Claude Code sessions can use the same WebIridium tab at once.
- Only one tab can be connected at a time. Connecting another tab takes over
  from the first; the first tab shows **Try again** to take it back.
- The pairing code is stored in `~/.webiridium/bridge-token`. Deleting that
  file makes the connector create a new code the next time it starts.
- To uninstall: `claude mcp remove webiridium -s user`, then click
  **Disconnect** in WebIridium's settings.
