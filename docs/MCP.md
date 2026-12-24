# MCP in Termates

Termates uses the [Model Context Protocol](https://modelcontextprotocol.io) in two places:

| Server | Source | Loaded by | Tools |
|---|---|---|---|
| **termates** (agent messaging) | `src/mcp-server.ts` | every Claude Code and Codex cligent, one instance each | `message_agent`, `list_teammates` |
| **termates-chief-mate** (orchestration) | `src/chief-mate-mcp-server.ts` (also shipped as `dist/keeper-mcp-server.js`) | only the Chief Mate's headless CLI run | 12 org tools, listed below |

Both are small stdio servers built on the official `@modelcontextprotocol/sdk`. They hold no state. Each tool call becomes one HTTP request to a Termates process on loopback, and the answer becomes the tool result.

Tool names, descriptions and input rules are declared once in each server with the helpers in `src/mcp-tools.ts`. The same declaration produces the JSON Schema clients see in `tools/list` and the checks run on every `tools/call`, so the two cannot drift apart.

## How agents talk

```mermaid
sequenceDiagram
    autonumber
    participant A as claude-dev<br/>(Claude Code in a PTY)
    participant MA as termates MCP server<br/>(claude-dev's own instance)
    participant W as Termates web server<br/>127.0.0.1:3200
    participant D as Daemon<br/>owns every PTY
    participant B as codex-dev<br/>(Codex in a PTY)

    A->>MA: tools/call message_agent {target: "codex-dev", message}
    Note over MA: validate input<br/>add identity from --project / --agent
    MA->>W: POST /api/projects/:id/messages {fromAgentId, fromAgentName, target, message}
    Note over W: sender must be in this project<br/>target resolved among its teammates
    W->>D: agent:inject {agentId, fromName, message}
    D->>B: types "[Message from claude-dev]: ..." into the terminal
    W-->>MA: {delivered: true, toAgentName: "codex-dev"}
    MA-->>A: "Message delivered to codex-dev."
    B->>B: replies by calling its own message_agent (target: "claude-dev")
```

Delivery is typing into the recipient's terminal, so no CLI needs an inbox. If the recipient is stopped, the call still succeeds but the result says `NOT delivered`, because Termates does not queue messages. Every message is also written to the project's transcript and activity feed.

You can watch this exchange, with every frame shown, in the live demo: open <https://termates.xenitsystems.com/demo> and pick the **MCP** tab. The demo runs in the browser on sample data and builds the same frames the real server sends.

## Transport

- **stdio, JSON-RPC 2.0.** The CLI spawns the server as a child process and talks over stdin/stdout. Logs go to stderr only, so they never corrupt the protocol stream.
- **Per-cligent configuration, never global.** Claude Code gets a session-scoped `--mcp-config` file. Codex gets a per-agent `[mcp_servers.termates_<id>]` section in `~/.codex/config.toml`, and stale sections are cleaned up (`src/mcp-config.ts`). The user's own MCP setup is untouched.
- **Arguments set the identity.** Termates starts each instance with `--hub <url> --project <id> --agent <id> --name <name>`. The Chief Mate's server gets `--daemon <url>`.
- **Timeouts.** Agent server calls to the web server give up after 10 s. Chief Mate calls use per-tool limits, from 8 s for reads up to 200 s for `broadcast`, which waits for every agent's reply. A timeout or an unreachable backend becomes a tool error such as `Tool call failed: cannot reach http://127.0.0.1:3200 (ECONNREFUSED)`.

## Tools

### termates (agent messaging)

| Tool | Arguments | What it does |
|---|---|---|
| `message_agent` | `target` (required, ≤200 chars), `message` (required, ≤32,000 chars) | Sends a message to a teammate in the same project. `target` is matched case-insensitively by name, then by name or role substring. Ambiguous names are an error. |
| `list_teammates` | none | Lists the other agents in the project with CLI, live status and role. |

### termates-chief-mate (orchestration)

| Tool | Arguments | What it does |
|---|---|---|
| `list_projects` | none | Every project with its agents and their live status. |
| `list_agents` | `project` | The agents of one project. |
| `get_agent_status` | `project`, `agent` | One agent's live status. |
| `get_project_overview` | `project` | The project's wiki overview page. |
| `read_wiki` | `project`, `page?` | Lists wiki pages, or reads one. |
| `read_shared` | `project`, `file?` | Lists shared files, or reads one. |
| `create_project` | `name`, `cwd`, `description?` | Creates a project. `cwd` must be an absolute path or start with `~/`. |
| `create_agent` | `project`, `name`, `cli`, `role?`, `cwd?` | Adds a stopped agent. `cli` is one of `claude`, `codex`, `gemini`. |
| `start_agent` | `project`, `agent` | Boots an agent and waits until it is ready. |
| `stop_agent` | `project`, `agent` | Stops an agent. Its session is kept. |
| `ask_agent` | `project`, `agent`, `message` | Types a message into one agent's live session and waits for the reply. Replies are captured for Claude agents only. |
| `broadcast` | `message`, `project?` | Asks every running agent the same thing and collects the replies. |

`project` and `agent` accept a name, a role or an id.

### Input validation

Every input schema declares `required`, `maxLength`, `enum` where it applies, and `additionalProperties: false`. The server enforces the same rules itself, because clients are not required to:

- unknown arguments, wrong types, empty or oversized values, a `cli` outside the list, and relative paths are rejected;
- all problems are reported in one message, for example `Invalid input for message_agent: "message" is required; unknown argument "cc" (allowed: target, message).`;
- an unknown tool name gets the list of tools the server has;
- invalid input never reaches the HTTP backend.

Errors are returned as tool results with `isError: true`, not as protocol errors, so the model sees the message and can correct itself.

## Security model

**What a cligent can do through MCP.** Send a message to a teammate in its own project, and list those teammates. Nothing else: the agent server has no file, shell, project or lifecycle tools.

**What it cannot do through MCP.**

- *Pretend to be someone else.* The sender identity comes from the server's start-up arguments, which Termates writes. Neither tool has a sender field, and extra arguments are rejected. The web server also checks that the sender id belongs to the project in the URL.
- *Reach another project.* The project id is fixed per instance, and the recipient is resolved only among that project's agents. Project and agent ids must match `[A-Za-z0-9_-]`, so they cannot change the URL path.
- *Message an agent that is not running.* The call returns `NOT delivered`. Nothing is queued for later.

**The Chief Mate.** Its server is loaded only by the Chief Mate's own CLI run. That run has its built-in tools turned off (Codex shell and features, `--tools ""` for Claude, `tools.core: []` for Gemini), so these 12 tools are all it has: no shell and no file access. Within its workspace it can see and command every project, and `ask_agent` types into a live agent session as if the user had typed it. `create_project` and `create_agent` directories are checked by the daemon, which confines them to the workspace user's home in hosted mode.

**Authentication and where the boundary is.** Neither server authenticates to its backend. The web server (`127.0.0.1:3200`) and the daemon (`127.0.0.1:3210`) listen on loopback and trust local callers. That makes MCP scoping a guard for well-behaved agents, not a wall between agents in the same workspace: every cligent runs as the same Linux user and has its CLI's own tools, so one with shell access could call the loopback API directly. The real security boundary is the workspace:

- In hosted mode each account is its own Unix user (`tm-xxxxxxxx`) with a hardened systemd unit and its own port block. nftables rules stop a workspace from reaching other workspaces' ports, private networks, or the root daemon.
- The control plane checks the Firebase ID token, keeps sessions as hashed tokens, and strips cookies before proxying, so a workspace never sees a session token.
- Self-hosted, keep the server on loopback and put it behind something like `tailscale serve`.

**Credentials.** No MCP server reads or forwards CLI credentials or API keys. Each CLI signs in with its own flow and keeps its credentials in the workspace user's home.

## Tests

`tests/mcp-servers.test.ts` bundles both servers, spawns each one as a child process, and drives it with the SDK's `Client` and `StdioClientTransport`, the way Claude Code or Codex would. A fake HTTP backend plays the web server and the daemon and records every request. The tests cover `tools/list`, every tool, the request each tool sends, input validation (with a check that nothing reached the backend), unknown tools, a server started without an identity, an identity containing `../`, and an unreachable backend.

```sh
npm run test:server -- mcp-servers
```

The demo's simulated exchange has its own tests in `client/src/features/demo/backend/DemoBackend.test.ts`.
