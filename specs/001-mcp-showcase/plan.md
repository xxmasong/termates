# Plan 001: MCP showcase

- `src/mcp-tools.ts`: one declaration per tool (fields with description, required, maxLength, enum, absolutePath). `toListing()` builds the JSON Schema for tools/list; `validateArgs()` enforces the same rules on tools/call. Shared `fetchWithTimeout()` turns network failures into readable errors.
- Both servers use it. The agent server also checks its own `--project` / `--agent` identity (safe id characters only, since they go into URL paths) and refuses to call the hub without one.
- `tests/mcp-servers.test.ts`: esbuild bundles both servers into `dist/`, `StdioClientTransport` spawns them, a fake `http` server plays the hub and the daemon and records requests.
- Demo: `DemoBackend` records an MCP trace (JSON-RPC request, hub request, result) for every message a Claude or Codex cligent sends. A demo-only `McpPanel` is passed to `TermatesShell` as an extra workspace tab, so production code paths do not change.
- Landing: one `Section` with a three-step sequence and a code sample, reusing landing tokens.
- Tablet fix in the terminal pane header CSS.
- `.github/workflows/ci.yml` on Node 22.
