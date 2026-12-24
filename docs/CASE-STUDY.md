# Termates: case study

Termates runs Claude Code, Codex and Gemini CLI side by side in real terminals in one browser workspace. Agents message each other, share a wiki and files, and take direction from an orchestrator, the Chief Mate. It runs locally or hosted, with one isolated Linux workspace per user.

Live: <https://termates.xenitsystems.com> · Demo, no sign-up: <https://termates.xenitsystems.com/demo>

## Problem

I used several coding agents on one project: frontend, API, review. Each lived in its own terminal. I moved context between them by copy and paste, and closing my laptop killed every session.

I wanted one place where:

- every agent runs as its real CLI, with its own login and features;
- agents can hand work to each other without me in the middle;
- sessions keep running when I close the browser or deploy a new version;
- other people can use it without being able to reach each other's files.

## Constraints

- **Subscriptions, not API keys.** The agents had to run on the user's own Claude, ChatGPT or Gemini subscription, so I couldn't use metered API calls. That rules out headless agent SDKs for the main agents. They have to run as interactive CLIs.
- **A starting codebase.** I started from TermHive, an open-source project. Its backend already had a daemon, PTY handling, an agent MCP server and a Codex-only orchestrator. It had no tests and no multi-user story. Its frontend was not something I wanted to build on.
- **One small VM.** Hosted mode had to run many users on a single Linux host without a container platform.

## Approach

My first commit froze the TermHive backend and wrote its API down as a contract (`docs/CONTRACT.md`): REST routes, WebSocket messages and shared types. I rebuilt the client from scratch against it in phases. Only after the new client worked end to end did I change the backend: correctness first (storage lock, input validation, safe process launch), then hosted mode (control plane, provisioning, proxy, firewall), then the orchestrator (more engines, tighter tool limits).

## Key decisions

### 1. Keep the agents in a separate daemon

**Options:** run PTYs inside the web server (simpler), or keep TermHive's separate daemon.
**Choice:** keep the daemon. It owns every PTY and talks to the web server over a loopback WebSocket. A web server restart or crash doesn't kill agents. The browser re-attaches and gets the scrollback back.
**Cost:** two processes writing the same `project.json`. Concurrent writes silently dropped each other's changes, and two quick creates could get past the plan's agent limit. I added a workspace-wide lock built on an atomic `mkdir`, re-entrant and safe against stale locks (`src/storage-lock.ts`). A test runs two worker processes and fails without it.

### 2. Every agent is a real terminal

**Options:** structured, chat-style panes (Codex had one through `codex app-server`), or a PTY for every CLI.
**Choice:** PTY for every CLI. Mixed panes meant one of three never behaved like the others. Now `src/daemon/runtime.ts` doesn't branch on CLI at all.
**Cost:** I lost Codex thread resume across daemon restarts and its structured turn status. I also dropped OpenCode support rather than carry a half-working fourth CLI.

### 3. MCP for agent-to-agent messages

**Options:** a custom plugin per CLI, a shared inbox file agents poll, or MCP.
**Choice:** MCP. Every CLI already speaks it. Each agent gets a stdio server with its own identity (`src/mcp-server.ts`). The server's two tools post to the web server, which types the message into the target's live terminal. Claude gets a session-scoped config file. Codex gets a per-agent section in its global config. The user's own MCP setup is never touched.
**Cost:** only Claude replies can be captured automatically. The Chief Mate reads them from Claude's session transcript after a lifecycle hook reports the turn ended. Codex and Gemini messages are one-way, and Gemini cligents don't have the server yet.

### 4. Per-user isolation with Linux users, systemd and nftables

**Options:** a container per user, a VM per user, or plain Linux isolation.
**Choice:** a Unix user and a hardened `termates-ws@` systemd unit per account (`ProtectSystem=strict`, private home, no capabilities, memory and task limits), plus an nftables table. Workspace users can't reach private networks, other workspaces' ports or the root daemon. Packets sent *from* someone else's port are dropped, so a user can't squat a port while its owner restarts.
**Cost:** the security model depends on host setup being right. I scripted it (`deploy/install-cloud.sh`, `termates-admin sync-firewall`).

### 5. A transport seam for a serverless demo

**Options:** a screen recording, a shared demo account on a real server, or the real UI on a fake backend.
**Choice:** route every `fetch`, subscription and WebSocket through one module (`client/src/lib/transport`). The `/demo` route installs an in-memory backend before anything mounts. It answers REST and GraphQL and plays scripted terminal output. Visitors get the real interface with no sign-up and no server cost.
**Cost:** the fake backend can drift from the real one. It has its own 15 tests, including one that checks nothing reaches the network.

## Results

- Live at termates.xenitsystems.com, with hosted sign-up and a public demo.
- 120 server tests across 37 suites and 15 client tests, all passing. TermHive's backend had none.
- Client and server type checks and ESLint are clean (zero warnings allowed).
- The client is split into lazy chunks. The largest is the shared vendor chunk at 112.5 kB gzipped. Firebase loads as its own chunk.
- Since the frozen baseline, `src/` has about 6,000 lines added and 1,850 removed across 58 files.

I have no usage numbers to report.

## Lessons

- **Freeze before you rebuild.** The contract let me replace the whole frontend without breaking the backend.
- **Two writers need a lock, even for rare writes.**
- **A read-only sandbox isn't read-only access.** Codex's shell could still read any file. I had to turn tools off, not just sandbox them.
- **Don't let a shell parse arguments.** A space in a project name broke launch; a quote could have run commands. `"$@"` fixed both.

## Next steps

- Give Gemini cligents the messaging server, and capture Codex and Gemini replies.
- Add client tests beyond the demo backend.
- Move storage to SQLite if workspaces grow past a handful of projects.
- Restore Codex session resume after a daemon restart.
