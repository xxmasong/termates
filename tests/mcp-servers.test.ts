/**
 * End-to-end tests for both stdio MCP servers. Each server is bundled, spawned
 * as a child process and driven with the official MCP SDK client over stdio,
 * exactly as Claude Code or Codex would. A fake HTTP backend stands in for the
 * Termates web server (agent server) and the daemon (Chief Mate server), and
 * records every request so the tests can check what reached it.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { build } from 'esbuild';

interface Recorded {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

type Reply = { status?: number; body: unknown };
type RouteTable = Record<string, (req: Recorded) => Reply>;

interface FakeBackend {
  url: string;
  requests: Recorded[];
  routes: RouteTable;
  close: () => Promise<void>;
}

async function startBackend(routes: RouteTable): Promise<FakeBackend> {
  const requests: Recorded[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const url = new URL(req.url || '/', 'http://x');
      const rec: Recorded = {
        method: req.method || 'GET',
        path: url.pathname + url.search,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
      };
      requests.push(rec);
      const handler = routes[`${rec.method} ${url.pathname}`];
      const reply = handler ? handler(rec) : { status: 404, body: { error: 'no such route' } };
      res.writeHead(reply.status ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    routes,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

// Bundled into dist/ so the servers' bare imports resolve from node_modules.
const root = process.cwd();
const outdir = fs.mkdtempSync(path.join(root, 'dist', '.mcp-servers-'));
const bundles = {
  agent: path.join(outdir, 'mcp-server.mjs'),
  chief: path.join(outdir, 'chief-mate-mcp-server.mjs'),
};

async function connect(file: string, args: string[]) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [file, ...args],
    stderr: 'pipe',
  });
  const client = new Client({ name: 'termates-tests', version: '1.0.0' });
  await client.connect(transport);
  return client;
}

type CallResult = { content: Array<{ type: string; text?: string }>; isError?: boolean };

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as CallResult;
  return { text: result.content.map((part) => part.text ?? '').join('\n'), isError: result.isError === true };
}

before(async () => {
  await build({
    entryPoints: {
      'mcp-server': path.join(root, 'src/mcp-server.ts'),
      'chief-mate-mcp-server': path.join(root, 'src/chief-mate-mcp-server.ts'),
    },
    outdir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    outExtension: { '.js': '.mjs' },
    logLevel: 'warning',
  });
});

after(() => fs.rmSync(outdir, { recursive: true, force: true }));

describe('agent MCP server (message_agent, list_teammates)', () => {
  let hub: FakeBackend;
  let client: Client;
  const routes: RouteTable = {
    'POST /api/projects/p1/messages': (req) =>
      req.body?.target === 'ghost'
        ? { status: 404, body: { error: 'No teammate named "ghost" in this project' } }
        : { body: { delivered: req.body?.target !== 'sleeper', toAgentName: req.body?.target } },
    'GET /api/projects/p1/agents/a1/teammates': () => ({
      body: {
        teammates: [
          { name: 'codex-dev', role: 'API', cli: 'codex', status: 'running' },
          { name: 'gemini-review', cli: 'gemini', status: 'stopped' },
        ],
      },
    }),
  };

  before(async () => {
    hub = await startBackend(routes);
    client = await connect(bundles.agent, ['--hub', hub.url, '--project', 'p1', '--agent', 'a1', '--name', 'claude-dev']);
  });
  after(async () => {
    await client.close();
    await hub.close();
  });

  it('lists both tools with strict input schemas', async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name), ['message_agent', 'list_teammates']);
    const message = tools[0];
    assert.deepEqual(message.inputSchema.required, ['target', 'message']);
    assert.equal(message.inputSchema.additionalProperties, false);
    assert.equal((message.inputSchema.properties?.message as { maxLength: number }).maxLength, 32_000);
  });

  it('message_agent posts the sender identity from its arguments, not from the model', async () => {
    const before = hub.requests.length;
    const result = await call(client, 'message_agent', { target: ' codex-dev ', message: 'API is ready' });
    assert.equal(result.isError, false);
    assert.equal(result.text, 'Message delivered to codex-dev.');
    const req = hub.requests[before];
    assert.equal(req.method, 'POST');
    assert.equal(req.path, '/api/projects/p1/messages');
    assert.deepEqual(req.body, {
      fromAgentId: 'a1',
      fromAgentName: 'claude-dev',
      target: 'codex-dev',
      message: 'API is ready',
    });
  });

  it('message_agent says plainly when the target is not running', async () => {
    const result = await call(client, 'message_agent', { target: 'sleeper', message: 'hello' });
    assert.equal(result.isError, false);
    assert.match(result.text, /^NOT delivered: sleeper is not running/);
  });

  it('message_agent passes the hub error back as a tool error', async () => {
    const result = await call(client, 'message_agent', { target: 'ghost', message: 'hello' });
    assert.equal(result.isError, true);
    assert.equal(result.text, 'Failed to send: No teammate named "ghost" in this project');
  });

  it('list_teammates formats each teammate on one line', async () => {
    const result = await call(client, 'list_teammates');
    assert.equal(result.isError, false);
    assert.equal(result.text, 'Teammates:\n- codex-dev (codex, running) — API\n- gemini-review (gemini, stopped)');
  });

  it('rejects bad input before anything reaches the hub', async () => {
    const before = hub.requests.length;
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ target: 'codex-dev' }, /"message" is required/],
      [{ target: 'codex-dev', message: '   ' }, /"message" must not be empty/],
      [{ target: 42, message: 'hi' }, /"target" must be a string, got number/],
      [{ target: 'codex-dev', message: 'hi', cc: 'all' }, /unknown argument "cc" \(allowed: target, message\)/],
      [{ target: 'codex-dev', message: 'x'.repeat(32_001) }, /"message" is 32001 characters; the limit is 32000/],
    ];
    for (const [args, pattern] of cases) {
      const result = await call(client, 'message_agent', args);
      assert.equal(result.isError, true, JSON.stringify(args).slice(0, 80));
      assert.match(result.text, /^Invalid input for message_agent: /);
      assert.match(result.text, pattern);
    }
    const listResult = await call(client, 'list_teammates', { project: 'other' });
    assert.equal(listResult.isError, true);
    assert.match(listResult.text, /this tool takes no arguments/);
    assert.equal(hub.requests.length, before);
  });

  it('names the available tools when asked for an unknown one', async () => {
    const result = await call(client, 'delete_everything');
    assert.equal(result.isError, true);
    assert.equal(result.text, 'Unknown tool: delete_everything. This server has: message_agent, list_teammates.');
  });

  it('refuses to send when started without an identity', async () => {
    const anon = await connect(bundles.agent, ['--hub', hub.url]);
    try {
      const before = hub.requests.length;
      const result = await call(anon, 'message_agent', { target: 'codex-dev', message: 'hi' });
      assert.equal(result.isError, true);
      assert.match(result.text, /without a valid --project and --agent/);
      assert.equal(hub.requests.length, before);
    } finally {
      await anon.close();
    }
  });

  it('refuses path characters in its identity', async () => {
    const sneaky = await connect(bundles.agent, ['--hub', hub.url, '--project', '../admin', '--agent', 'a1']);
    try {
      const result = await call(sneaky, 'list_teammates');
      assert.equal(result.isError, true);
      assert.match(result.text, /without a valid --project and --agent/);
    } finally {
      await sneaky.close();
    }
  });

  it('reports an unreachable hub as a clear tool error', async () => {
    const dead = await startBackend({});
    const deadUrl = dead.url;
    await dead.close();
    const orphan = await connect(bundles.agent, ['--hub', deadUrl, '--project', 'p1', '--agent', 'a1']);
    try {
      const result = await call(orphan, 'list_teammates');
      assert.equal(result.isError, true);
      assert.match(result.text, /^Tool call failed: cannot reach http:\/\/127\.0\.0\.1:\d+/);
    } finally {
      await orphan.close();
    }
  });
});

describe('Chief Mate MCP server (12 org tools)', () => {
  let daemon: FakeBackend;
  let client: Client;
  const snapshot = {
    projects: [
      {
        id: 'proj-1',
        name: 'Checkout revamp',
        description: 'New checkout flow',
        cwd: '/home/demo/checkout',
        agents: [
          { id: 'ag-1', name: 'claude-dev', role: 'Frontend', cli: 'claude', status: 'running' },
          { id: 'ag-2', name: 'codex-dev', role: 'API', cli: 'codex', status: 'idle' },
        ],
      },
    ],
  };
  const routes: RouteTable = {
    'GET /org/snapshot': () => ({ body: snapshot }),
    'GET /org/wiki': (req) =>
      req.path.includes('overview=1')
        ? { body: { ok: true, projectName: 'Checkout revamp', page: 'overview.md', content: 'Ship the new checkout.' } }
        : req.path.includes('page=')
          ? { body: { ok: true, projectName: 'Checkout revamp', page: 'decisions.md', content: 'Use Stripe.' } }
          : { body: { ok: true, projectName: 'Checkout revamp', pages: ['overview.md', 'decisions.md'] } },
    'GET /org/shared': (req) =>
      req.path.includes('file=')
        ? { body: { ok: true, projectName: 'Checkout revamp', file: 'api.md', content: 'POST /orders' } }
        : { body: { ok: true, projectName: 'Checkout revamp', files: ['api.md'] } },
    'POST /org/create-project': (req) => ({
      body: { ok: true, status: 'created', projectName: req.body?.name, cwd: req.body?.cwd },
    }),
    'POST /org/create-agent': (req) => ({
      body: {
        ok: true,
        status: 'created',
        projectName: 'Checkout revamp',
        agentName: req.body?.name,
        cli: req.body?.cli,
      },
    }),
    'POST /org/start-agent': () => ({
      body: { ok: true, status: 'started', agentName: 'codex-dev', projectName: 'Checkout revamp' },
    }),
    'POST /org/stop-agent': () => ({
      body: { ok: true, status: 'stopped', agentName: 'codex-dev', projectName: 'Checkout revamp' },
    }),
    'POST /org/ask-agent': () => ({
      body: { ok: true, status: 'replied', agentName: 'claude-dev', projectName: 'Checkout revamp', reply: 'Tests pass.' },
    }),
    'POST /org/broadcast': () => ({
      body: {
        ok: true,
        replies: [{ projectName: 'Checkout revamp', agentName: 'claude-dev', cli: 'claude', status: 'replied', reply: 'On it.' }],
        skipped: [{ projectName: 'Checkout revamp', agentName: 'codex-dev', reason: 'stopped' }],
      },
    }),
  };

  before(async () => {
    daemon = await startBackend(routes);
    client = await connect(bundles.chief, ['--daemon', `${daemon.url}/`]);
  });
  after(async () => {
    await client.close();
    await daemon.close();
  });

  it('lists the 12 org tools, each with a strict schema', async () => {
    const { tools } = await client.listTools();
    assert.equal(tools.length, 12);
    for (const tool of tools) {
      assert.equal(tool.inputSchema.additionalProperties, false, tool.name);
      assert.ok(tool.description && tool.description.length > 20, tool.name);
    }
    const createAgent = tools.find((t) => t.name === 'create_agent');
    assert.deepEqual((createAgent?.inputSchema.properties?.cli as { enum: string[] }).enum, ['claude', 'codex', 'gemini']);
  });

  const happyPaths: Array<{ tool: string; args: Record<string, unknown>; route: string; expect: RegExp }> = [
    { tool: 'list_projects', args: {}, route: 'GET /org/snapshot', expect: /## Checkout revamp — New checkout flow\n {2}- claude-dev \(claude, running\) — Frontend/ },
    { tool: 'list_agents', args: { project: 'checkout' }, route: 'GET /org/snapshot', expect: /^Agents in Checkout revamp:\n- claude-dev/ },
    { tool: 'get_agent_status', args: { project: 'proj-1', agent: 'API' }, route: 'GET /org/snapshot', expect: /^codex-dev \(codex, role: API\) in Checkout revamp — status: idle$/ },
    { tool: 'get_project_overview', args: { project: 'Checkout revamp' }, route: 'GET /org/wiki', expect: /Ship the new checkout\./ },
    { tool: 'read_wiki', args: { project: 'Checkout revamp' }, route: 'GET /org/wiki', expect: /wiki pages:\n- overview\.md\n- decisions\.md/ },
    { tool: 'read_wiki', args: { project: 'Checkout revamp', page: 'decisions.md' }, route: 'GET /org/wiki', expect: /Use Stripe\./ },
    { tool: 'read_shared', args: { project: 'Checkout revamp' }, route: 'GET /org/shared', expect: /shared files:\n- api\.md/ },
    { tool: 'read_shared', args: { project: 'Checkout revamp', file: 'api.md' }, route: 'GET /org/shared', expect: /POST \/orders/ },
    { tool: 'create_project', args: { name: 'MedVault', cwd: '/home/demo/medvault' }, route: 'POST /org/create-project', expect: /^Created project "MedVault" at \/home\/demo\/medvault\.$/ },
    { tool: 'create_agent', args: { project: 'Checkout revamp', name: 'QA', cli: 'Codex' }, route: 'POST /org/create-agent', expect: /^Added agent "QA" \(codex\) to Checkout revamp/ },
    { tool: 'start_agent', args: { project: 'Checkout revamp', agent: 'codex-dev' }, route: 'POST /org/start-agent', expect: /is now running and ready/ },
    { tool: 'stop_agent', args: { project: 'Checkout revamp', agent: 'codex-dev' }, route: 'POST /org/stop-agent', expect: /has been stopped/ },
    { tool: 'ask_agent', args: { project: 'Checkout revamp', agent: 'claude-dev', message: 'Status?' }, route: 'POST /org/ask-agent', expect: /claude-dev \(Checkout revamp\) replied:\n\nTests pass\./ },
    { tool: 'broadcast', args: { message: 'Status?' }, route: 'POST /org/broadcast', expect: /Broadcast to 1 agent\(s\)[\s\S]*On it\.[\s\S]*Skipped \(not running\): codex-dev/ },
  ];

  for (const step of happyPaths) {
    it(`${step.tool} ${JSON.stringify(step.args)} calls ${step.route}`, async () => {
      const before = daemon.requests.length;
      const result = await call(client, step.tool, step.args);
      assert.equal(result.isError, false, result.text);
      assert.match(result.text, step.expect);
      const hit = daemon.requests.slice(before).map((r) => `${r.method} ${r.path.split('?')[0]}`);
      assert.ok(hit.includes(step.route), `expected ${step.route}, got ${hit.join(', ')}`);
    });
  }

  it('normalises the CLI name before it reaches the daemon', async () => {
    await call(client, 'create_agent', { project: 'Checkout revamp', name: 'QA', cli: ' GEMINI ' });
    const last = daemon.requests.at(-1);
    assert.equal(last?.body?.cli, 'gemini');
  });

  it('rejects bad input without calling the daemon', async () => {
    const before = daemon.requests.length;
    const cases: Array<[string, Record<string, unknown>, RegExp]> = [
      ['create_agent', { project: 'Checkout revamp', name: 'QA', cli: 'cursor' }, /"cli" must be one of claude, codex, gemini, got "cursor"/],
      ['create_project', { name: 'X', cwd: 'relative/dir' }, /"cwd" must be an absolute path/],
      ['ask_agent', { project: 'Checkout revamp', agent: 'claude-dev' }, /"message" is required/],
      ['list_agents', { project: ['a'] }, /"project" must be a string, got array/],
      ['broadcast', { message: 'hi', everyone: 'yes' }, /unknown argument "everyone"/],
      ['get_agent_status', {}, /"project" is required; "agent" is required/],
    ];
    for (const [tool, args, pattern] of cases) {
      const result = await call(client, tool, args);
      assert.equal(result.isError, true, tool);
      assert.match(result.text, new RegExp(`^Invalid input for ${tool}: `));
      assert.match(result.text, pattern);
    }
    assert.equal(daemon.requests.length, before);
  });

  it('returns not-found errors for unknown projects and agents', async () => {
    const noProject = await call(client, 'list_agents', { project: 'nope' });
    assert.equal(noProject.isError, true);
    assert.equal(noProject.text, 'No project matching "nope".');
    const noAgent = await call(client, 'get_agent_status', { project: 'Checkout revamp', agent: 'nobody' });
    assert.equal(noAgent.isError, true);
    assert.equal(noAgent.text, 'No agent matching "nobody" in Checkout revamp.');
  });

  it('names the available tools when asked for an unknown one', async () => {
    const result = await call(client, 'run_shell', { command: 'id' });
    assert.equal(result.isError, true);
    assert.match(result.text, /^Unknown tool: run_shell\. This server has: list_projects, list_agents, /);
  });
});
