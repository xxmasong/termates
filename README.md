
# Termates

Termates puts Claude Code, Codex, Gemini CLI and OpenCode in the same browser window. Each agent gets its own terminal. Resize the panes to follow several sessions at once, or open an agent's transcript to find an earlier command.

Termates started from [TermHive](https://github.com/0x0funky/TermHive). I kept and extended its backend and rebuilt the frontend from scratch.

## Start a local workspace

Use Node.js 22. From the repository root, run these commands.

```sh
npm ci
npm run build
npm run start:all
```

Open <http://127.0.0.1:3200>. You can sign in to the supported CLIs from the browser. Agents can send each other messages over MCP. Use the shared project wiki for notes and the file area for work that another agent needs to pick up.

## What stays running

The web server handles browser connections. A separate daemon owns the terminal sessions. Restarting just the web server leaves the agents running. Stopping the whole `start:all` process stops the daemon too.

The local server listens on loopback by default. Hosted mode adds account sign-up, usage limits and a separate Linux workspace per user. Its isolation depends on systemd and nftables.

For frontend and API changes, run `npm run dev:client` and `npm run dev:server` in separate terminals. The [client and server contract](docs/CONTRACT.md) covers REST, GraphQL and WebSocket messages.
