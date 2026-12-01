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

- If it prints `Scope: User config` and `Status: ✔ Connected`, the connector is
  installed. Skip to step 4.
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
claude mcp add webiridium --scope user -- npx -y webiridium-mcp
```

`--scope user` makes it available in every folder, not just the current one.
`npx -y` downloads the connector from npm the first time and keeps it up to
date afterwards.

Then check it:

```sh
claude mcp get webiridium
```

It should show `Scope: User config`. The status may say it is still starting;
that is fine.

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

1. Open WebIridium at https://sys-bio.github.io/WebIridium/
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
| A page at some other address was turned away | Open WebIridium at https://sys-bio.github.io/WebIridium/ or at `localhost`, not through a network address. |
| Another copy is running with a different pairing code | Some Claude Code config sets `WEBIRIDIUM_BRIDGE_TOKEN` differently. Run `claude mcp list` and make every `webiridium` entry use the same value, or none. |
| The connector is reconnecting | Wait a second and check again. This happens when another Claude Code session closes. |
| Only `webiridium_connection_status` is listed and the tab says "Waiting for Claude Code" | The browser cannot reach the connector. Check that nothing else uses port 7323, and that the browser allowed the page to access local network devices if it asked. |

Other notes:

- Several Claude Code sessions can use the same WebIridium tab at once.
- Only one tab can be connected at a time. Connecting another tab takes over
  from the first; the first tab shows **Try again** to take it back.
- The pairing code is stored in `~/.webiridium/bridge-token`. Deleting that
  file makes the connector create a new code the next time it starts.
- To uninstall: `claude mcp remove webiridium -s user`, then click
  **Disconnect** in WebIridium's settings.
