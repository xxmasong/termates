# Termates

Run Claude Code, Codex and Gemini CLI side by side in real terminals, in one browser workspace, and let them talk to each other.

**[Try the live demo](https://termates.xenitsystems.com/demo)** (no sign-up, runs in your browser on sample data) · [termates.xenitsystems.com](https://termates.xenitsystems.com)

![The Termates workspace: three agent terminals (Claude Code, Codex, Gemini CLI) in one project, with the project list, usage meters and the Chief Mate search bar](docs/images/workspace.png)

## The problem

Coding agents are good at one task at a time. Real work has several: a frontend change, the API it calls, and a review. Running three agent CLIs means three terminal windows, three logins and copy-paste between them. The agents can't see each other's work, and they all stop when you close your laptop.

## What it does

- **Cligents.** Each agent is a real CLI in a real terminal (a PTY streamed to xterm.js). It is not a chat imitation of one. I call one agent terminal a *cligent*. Panes resize, and you can attach and detach without losing the scrollback.
- **Agent-to-agent messages over MCP.** Every Claude Code and Codex cligent starts with a small `termates` MCP server. It gives them `message_agent` and `list_teammates`. A message is typed into the recipient's live terminal, so the recipient sees it the way it would see the user.
- **Shared wiki and file area.** Each project has a wiki for lasting notes and a shared folder for hand-offs. Agents read and write them as plain files. The UI updates live.
- **Activity timeline.** Starts, stops, messages and file changes in one feed. It survives restarts.
- **Chief Mate.** An orchestrator you talk to in plain language. It can list projects and agents, read the wiki, create and start agents, broadcast, and `ask_agent`: send one agent a task and wait for its reply. It runs on Codex, Claude or Gemini (your pick). It gets only its own 12 MCP tools: no shell, no file access.
- **Browser sign-in to the CLIs.** Log in to each CLI from the browser. Credentials stay in your own workspace.
- **Hosted mode.** Sign in with email or Google and get your own isolated Linux workspace. The ID token is verified on our own server.
- **Landing page and demo.** A one-click `/demo` with fictional data, a demo terms step and live avatars showing who else is in it. It resets nightly at 12:00 AM (UTC+8), with a maintenance notice that pauses actions.
- **Your data.** Download your data or delete your account yourself.
- **Legal pages.** Terms, Privacy and Demo terms with contents, short summaries and print or PDF.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React + xterm.js] -- "REST, GraphQL (SSE), WebSocket /ws" --> W

  subgraph WS[One workspace: one Linux user]
    W[Web server<br/>Express, GraphQL Yoga<br/>127.0.0.1:3200] -- "local WebSocket" --> D[Daemon<br/>owns every PTY<br/>127.0.0.1:3210]
    D --> P1[claude]
    D --> P2[codex]
    D --> P3[gemini]
    P1 -. stdio .-> M[termates MCP server]
    P2 -. stdio .-> M
    M -- "HTTP /api/.../messages" --> W
    D --> CM[Chief Mate<br/>one headless CLI run per turn]
    CM -. stdio .-> KM[Chief Mate MCP server<br/>12 tools]
    KM -- "HTTP org API" --> D
    W & D --> FS[(~/.termates<br/>project.json, wiki, shared files)]
  end

  subgraph Cloud[Hosted mode only]
    C[Control plane<br/>Firebase token check, sessions,<br/>provisioner, proxy] --> W
  end
  B2[Signed-in user] --> C
```

| Part | Where | What it does |
|---|---|---|
| Client | `client/src/` | React 18, TanStack Query for server state, Recoil for UI state, xterm.js for terminals. Organised by feature (`features/agents`, `features/terminal`, `features/wiki`, ...). |
| Transport seam | `client/src/lib/transport/` | Every `fetch`, GraphQL subscription and WebSocket goes through one module. The demo swaps in an in-browser backend here. |
| Web server | `src/server.ts`, `src/routes.ts`, `src/graphql/` | REST and GraphQL API, the browser WebSocket, voice and CLI login. Holds no agent processes. |
| Daemon | `src/daemon/` | Owns every PTY, keeps scrollback, receives Claude Code lifecycle hooks, hosts the Chief Mate. |
| PTY layer | `src/pty-manager.ts`, `src/daemon/runtime.ts` | Starts each CLI with its arguments passed as `"$@"`, never parsed by a shell. Writes per-agent MCP config and instructions. |
| Agent MCP server | `src/mcp-server.ts`, `src/mcp-config.ts` | stdio MCP server per agent with `message_agent` and `list_teammates`. |
| Chief Mate | `src/daemon/orchestrator.ts`, `chief-mate-engines.ts`, `chief-mate-dispatch.ts`, `src/chief-mate-mcp-server.ts` | Conversations, engine choice (Codex, Claude, Gemini), and the 12 org tools. |
| Storage | `src/storage.ts`, `src/storage-lock.ts` | JSON and Markdown files under `~/.termates`, with a cross-process lock and path guards. |
| Control plane | `src/cloud/` | Firebase ID token check (no firebase-admin), hashed session tokens, SQLite accounts, provisioner, reverse proxy, plan limits. |
| Host setup | `deploy/systemd/`, `deploy/nftables/` | `termates-ws@<user>.service` sandbox unit per user, and firewall rules that keep workspaces apart. |

CI (`.github/workflows/ci.yml`) runs lint, both type checks, server and client tests, and the build on every push and pull request.

The full client/server contract (REST routes, WebSocket messages, shared types) is in [docs/CONTRACT.md](docs/CONTRACT.md).

## MCP: how agents talk

![The MCP panel in the live demo: codex-dev calls message_agent, the termates MCP server posts it to the web server, and the reply comes back as a JSON-RPC result](docs/images/mcp-panel.png)

Termates ships two stdio MCP servers built on the official SDK:

- **`termates`** (`src/mcp-server.ts`), one instance per Claude Code or Codex cligent: `message_agent` and `list_teammates`. The sender identity comes from the server's start-up arguments, never from the model, and a recipient is resolved only inside the sender's project.
- **`termates-chief-mate`** (`src/chief-mate-mcp-server.ts`), loaded only by the Chief Mate: 12 org tools (`list_projects`, `ask_agent`, `broadcast`, `create_agent`, ...).

Each tool is declared once (`src/mcp-tools.ts`). That one declaration gives the JSON Schema in `tools/list` (`required`, `maxLength`, `enum`, `additionalProperties: false`) and the checks the server runs on every call. Bad input comes back as a tool error that names the field, before anything reaches the backend. `tests/mcp-servers.test.ts` spawns both servers and drives every tool through the SDK's stdio client.

[docs/MCP.md](docs/MCP.md) has the tool reference, the transport, a sequence diagram and the security model, including where the real boundary is. You can watch a `message_agent` exchange, with the JSON-RPC and HTTP frames, in the demo's **MCP** tab.

## Key decisions and trade-offs

Some of these I inherited from TermHive and chose to keep; the rest are mine. Each one says which.

**The daemon is separate from the web server.** This came from TermHive, and I kept it on purpose. Agent sessions are long and expensive to lose. The daemon owns every PTY and talks to the web server over a loopback WebSocket. The web server can restart or crash without killing agents. When it comes back, the browser re-attaches and the daemon replays the scrollback. The cost: two processes, a wire protocol (`src/daemon/protocol.ts`), and both write the same `project.json`. That last part caused a real race, which I fixed with a cross-process lock (`src/storage-lock.ts`). `scripts/start-all.mjs` supervises both and restarts either one if it dies.

**Real terminals, not structured chat.** My change. Codex once ran inside a shared `codex app-server` and showed as a chat transcript. The other agents showed as terminals. I moved Codex to its interactive TUI in a PTY so every pane behaves the same, and `runtime.ts` stopped branching on CLI. I lost Codex thread resume across daemon restarts and its structured turn status. The same change dropped OpenCode support.

**MCP for agent messaging.** Also inherited and kept. Every agent CLI already speaks MCP, so one small stdio server works in all of them without a plugin per CLI. Each agent gets its own instance with its identity in the arguments. Claude gets a session-scoped `--mcp-config` file; Codex gets a per-agent section in `~/.codex/config.toml`. Neither touches the user's global MCP setup. Delivery is typing into the target's PTY, so no CLI needs an inbox. The cost: replies are only captured for Claude (the Chief Mate reads Claude's session transcript after a lifecycle hook says the turn ended). Codex and Gemini messages are one-way.

**Chief Mate runs on your own subscription, with no tools but its own.** My change. The TermHive orchestrator ran on Codex only. I made the engine a choice (Codex, Claude or Gemini). Each turn is one headless CLI run that resumes that engine's session. Built-in tools are turned off per engine: Codex's shell and other features, `--tools ""` for Claude, `tools.core: []` for Gemini. Only the Chief Mate MCP tools are left. Without this, a read-only sandbox could still read any file the workspace user can.

**Per-user isolation from Linux, not containers.** My design. Each account gets a Unix user (`tm-xxxxxxxx`, uid 20000–29999), a port block, and a hardened systemd unit (`ProtectSystem=strict`, `ProtectHome=tmpfs`, empty capability set, `MemoryMax`, `TasksMax`). nftables blocks workspace users from private networks, from each other's ports, and from the root daemon. It also drops packets sent *from* another workspace's port, so a user can't take over a port while its owner restarts. The control plane strips cookies before proxying, so a workspace never sees a session token. This is lighter than a container per user and fits one VM. The trade-off is that isolation depends on the host's systemd and nftables being set up right (`deploy/install-cloud.sh`).

**A transport seam for the demo.** My design. I wanted a demo with no sign-up and no server cost that is the real UI, not a video. All network calls go through `client/src/lib/transport`. `/demo` installs `DemoBackend`, which answers REST and GraphQL calls and fakes the WebSocket with scripted terminal output. Production code paths are unchanged. The demo can drift from the real backend, so it has its own tests (`client/src/features/demo/backend/DemoBackend.test.ts`).

## What I'd do next

- Give Gemini cligents the `termates` MCP server. Today they receive messages but can't send them over MCP.
- Capture replies for Codex and Gemini in `ask_agent`, not only Claude.
- Add more client tests. The client has one test file today (the demo backend). Most server modules have tests.
- Replace the file storage with SQLite once a workspace has many projects. The lock is fine at today's write rate.
- Bring back Codex session resume after a daemon restart.

## Running it locally

Needs Node.js 22 and at least one of `claude`, `codex` or `gemini` on your `PATH`.

```sh
npm ci
npm run build
npm run start:all   # daemon + web server
```

Open <http://127.0.0.1:3200>. The server listens on loopback and has no auth of its own. Put it behind something like `tailscale serve` if you want to reach it from another device.

For development, run `npm run dev:server` and `npm run dev:client` in two terminals.

Hosted mode (control plane, per-user workspaces) is set up by `deploy/install-cloud.sh` on a Linux host with systemd and nftables. See `deploy/cloud.env.example`.

## Tests and checks

```sh
npm run test:server     # node:test, bundled with esbuild, run under a throwaway HOME
npm run test:server -- mcp-servers   # just the MCP stdio client tests
npm run test:client     # vitest
npm run typecheck && npm run typecheck:server
npm run lint
npm run verify:cli-options   # checks the model/flag dropdowns against the real CLIs
```

At the time of writing: 120 server tests (37 suites) and 15 client tests pass. Both type checks and lint are clean. Server tests cover storage and its lock, MCP config writing, WebSocket frame validation, GraphQL limits, the Chief Mate engines and orchestrator, and every control-plane module (accounts, sessions, Firebase tokens, provisioner, proxy, usage).

The production client build splits into lazy chunks. The largest are the shared vendor chunk (112.5 kB gzipped) and xterm.js (72.8 kB gzipped). Firebase (34.0 kB gzipped) is a separate chunk.

## Origin and credits

Termates started from [TermHive](https://github.com/0x0funky/TermHive), an open-source project. I carried its backend over: the daemon, the PTY layer, the agent MCP server, voice, and an orchestrator that ran on Codex only. My first commit froze that backend and wrote down its contract ([docs/CONTRACT.md](docs/CONTRACT.md)) so I could build a new client against it.

Then I rebuilt the frontend from scratch and extended the backend. My backend work includes the Chief Mate's multi-engine runtime and tool lockdown, hosted mode with per-user isolation (`src/cloud/`, `deploy/`), GraphQL, the cross-process storage lock, input validation, and security hardening. Since that first commit, `src/` has changed by about 6,000 added and 1,850 removed lines across 58 files. The baseline had no tests; every test in `tests/` and `client/` came after it. The live demo and the transport seam are also new.
