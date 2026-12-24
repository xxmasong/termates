# Spec 001: MCP showcase

## User stories
1. As a reviewer, I can read one document (docs/MCP.md) that explains every MCP tool Termates ships, the transport, and what an agent can and cannot do.
2. As a maintainer, I can run tests that spawn both MCP servers over stdio and drive them with the official SDK client, so a broken tool shows up in CI.
3. As an agent (Claude Code or Codex), I get a clear, actionable error when I call a tool with bad input, instead of a silent failure or a confusing backend error.
4. As a demo visitor, I can open an "MCP" view in /demo and watch a message_agent exchange between two cligents, with the exact tool-call JSON.
5. As a landing-page visitor, I see a short, truthful section on how agents talk over MCP.
6. As a tablet user (820px), pane header labels never overlap.

## Acceptance criteria
- `npm run test:server` spawns `mcp-server` and `chief-mate-mcp-server`, calls `tools/list` and every tool, and checks the requests that reach the fake backend.
- Input schemas declare `required`, `maxLength`, `enum` (cli) and `additionalProperties: false`; the server enforces the same rules and rejects unknown arguments, wrong types, empty or oversized values, relative paths and unknown tools with `isError: true` and a message naming the field.
- Invalid input never reaches the HTTP backend.
- The demo MCP view works offline in the in-memory backend, has a dropdown-based sender/recipient picker, and shows JSON-RPC request, result and the hub request.
- No claim on the landing page that the code does not back (for example, Gemini cligents do not send over MCP yet).
- At 820px the terminal pane headers show name and status without overlap.
- CI workflow runs lint, type checks, tests and the build.
