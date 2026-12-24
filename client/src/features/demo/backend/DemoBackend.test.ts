import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ActivityEvent, Agent, Project, SharedContent, WSServerMessage } from '@/types';

import { fetchMe } from '@/features/account/api';
import { fetchProjectAgentSummaries } from '@/features/agents/api';
import { apiRequest } from '@/lib/api';
import { installTransport, uninstallTransport } from '@/lib/transport';
import { webSocketClient } from '@/lib/ws';

import { DEMO_PROJECT_ID, DEMO_REPLY_DELAY_MS, DEMO_STORY_START_MS } from '../constants';
import { DemoBackend } from './DemoBackend';

const api = async <T>(backend: DemoBackend, path: string, method = 'GET', body?: unknown) => {
  const response = await backend.fetch(`/api${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    method,
  });
  return {
    body: (response.status === 204 ? undefined : await response.json()) as T,
    status: response.status,
  };
};

const agentNamed = (backend: DemoBackend, name: string): Agent => {
  const agent = backend.agentsOf(DEMO_PROJECT_ID).find((item) => item.name === name);
  if (!agent) throw new Error(`missing ${name}`);
  return agent;
};

const messages = (backend: DemoBackend): ActivityEvent[] =>
  backend.state.activity.filter((event) => event.event === 'agent:message');

/** Lets queued socket frames (microtasks) reach their listeners. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

describe('demo backend', () => {
  let backend: DemoBackend;

  beforeEach(() => {
    vi.useFakeTimers();
    backend = new DemoBackend({ signupUrl: 'https://example.test/signup' });
  });

  afterEach(() => {
    backend.stop();
    vi.useRealTimers();
  });

  describe('seeded data', () => {
    it('has the sample project with three cligents', async () => {
      const projects = await api<Project[]>(backend, '/projects');
      expect(projects.body.map((project) => project.name)).toEqual(['Checkout revamp']);

      const agents = await api<Agent[]>(backend, `/projects/${DEMO_PROJECT_ID}/agents`);
      expect(agents.body.map((agent) => [agent.name, agent.cli, agent.role])).toEqual([
        ['claude-dev', 'claude', 'frontend'],
        ['codex-dev', 'codex', 'backend'],
        ['gemini-review', 'gemini', 'reviewer'],
      ]);
    });

    it('has a wiki, shared files, message history and usage', async () => {
      const status = await api<{ initialized: boolean }>(
        backend,
        `/projects/${DEMO_PROJECT_ID}/wiki/status`,
      );
      expect(status.body.initialized).toBe(true);

      const wiki = await api<SharedContent[]>(backend, `/projects/${DEMO_PROJECT_ID}/wiki`);
      expect(wiki.body.map((file) => file.filename)).toContain('_index.md');
      expect(wiki.body.length).toBeGreaterThanOrEqual(3);

      const files = await api<SharedContent[]>(backend, `/projects/${DEMO_PROJECT_ID}/content`);
      expect(files.body.length).toBeGreaterThanOrEqual(2);
      const nested = await api<SharedContent>(
        backend,
        `/projects/${DEMO_PROJECT_ID}/content/specs/checkout-api.md`,
      );
      expect(nested.body.content).toContain('POST /api/payments');

      const activity = await api<ActivityEvent[]>(
        backend,
        `/activity?projectId=${DEMO_PROJECT_ID}`,
      );
      expect(
        activity.body.filter((event) => event.event === 'agent:message').length,
      ).toBeGreaterThan(3);

      const usage = await api<Record<string, { session: { utilization: number } }>>(
        backend,
        '/usage',
      );
      expect(usage.body.claude.session.utilization).toBeGreaterThan(0);
      expect(Object.keys(usage.body)).toEqual(['claude', 'codex', 'gemini']);
    });

    it('signs the visitor straight into a ready workspace', async () => {
      const response = await backend.fetch('/auth/me');
      const me = (await response.json()) as { workspace: { state: string } };
      expect(response.status).toBe(200);
      expect(me.workspace.state).toBe('running');
    });

    it('answers the agent summaries query', async () => {
      const response = await backend.fetch('/graphql', {
        body: JSON.stringify({
          query: 'query ProjectAgentSummaries { projects { id agents { status } } }',
        }),
        method: 'POST',
      });
      const payload = (await response.json()) as {
        data: { projects: Array<{ agents: unknown[] }> };
      };
      expect(payload.data.projects[0].agents).toHaveLength(3);
    });
  });

  describe('lifecycle', () => {
    it('stops, starts and restarts a cligent', async () => {
      const agent = agentNamed(backend, 'codex-dev');
      const statuses: unknown[] = [];
      backend.subscribe(
        'subscription LiveAgentStatus { agentStatus { agentId } }',
        undefined,
        (data) => statuses.push(data),
      );

      const stop = await api<{ status: string }>(
        backend,
        `/projects/${DEMO_PROJECT_ID}/agents/${agent.id}/stop`,
        'POST',
      );
      expect(stop.body.status).toBe('stopped');
      expect(agent.status).toBe('stopped');
      expect(statuses).toContainEqual({ agentStatus: { agentId: agent.id, status: 'stopped' } });
      expect(backend.state.activity[0].event).toBe('agent:stopped');

      await api(backend, `/projects/${DEMO_PROJECT_ID}/agents/${agent.id}/start`, 'POST');
      expect(agent.status).toBe('running');
      vi.advanceTimersByTime(2_000);
      expect(agent.status).toBe('idle');

      const restart = await api<{ status: string }>(
        backend,
        `/projects/${DEMO_PROJECT_ID}/agents/${agent.id}/restart`,
        'POST',
      );
      expect(restart.body.status).toBe('restarting');
      expect(agent.status).toBe('stopped');
      vi.advanceTimersByTime(1_000);
      expect(agent.status).not.toBe('stopped');
    });

    it('creates and deletes a cligent', async () => {
      const created = await api<Agent>(backend, `/projects/${DEMO_PROJECT_ID}/agents`, 'POST', {
        cli: 'gemini',
        name: 'docs-writer',
        role: 'docs',
      });
      expect(created.status).toBe(201);
      expect(created.body.status).toBe('running');

      const duplicate = await api(backend, `/projects/${DEMO_PROJECT_ID}/agents`, 'POST', {
        name: 'docs-writer',
      });
      expect(duplicate.status).toBe(409);

      const removed = await api(
        backend,
        `/projects/${DEMO_PROJECT_ID}/agents/${created.body.id}`,
        'DELETE',
      );
      expect(removed.status).toBe(204);
      expect(backend.agentsOf(DEMO_PROJECT_ID)).toHaveLength(3);
    });
  });

  describe('messages', () => {
    it('delivers a message and the teammate replies', async () => {
      const from = agentNamed(backend, 'claude-dev');
      const result = await api<{ delivered: boolean; toAgentName: string }>(
        backend,
        `/projects/${DEMO_PROJECT_ID}/messages`,
        'POST',
        { fromAgentId: from.id, message: 'Can totals include tax?', target: 'codex-dev' },
      );
      expect(result.body).toMatchObject({ delivered: true, toAgentName: 'codex-dev' });
      expect(messages(backend)[0]).toMatchObject({ fromAgent: 'claude-dev', toAgent: 'codex-dev' });
      expect(backend.state.scrollback['demo-codex-dev']).toContain('[Message from claude-dev]');

      vi.advanceTimersByTime(DEMO_REPLY_DELAY_MS);
      expect(messages(backend)[0]).toMatchObject({ fromAgent: 'codex-dev', toAgent: 'claude-dev' });
    });

    it('does not deliver to a stopped teammate', async () => {
      const target = agentNamed(backend, 'gemini-review');
      backend.stopAgent(target);
      const result = await api<{ delivered: boolean }>(
        backend,
        `/projects/${DEMO_PROJECT_ID}/messages`,
        'POST',
        {
          fromAgentId: 'demo-claude-dev',
          message: 'Review please',
          target: 'gemini-review',
        },
      );
      expect(result.body.delivered).toBe(false);
      vi.advanceTimersByTime(DEMO_REPLY_DELAY_MS * 2);
      expect(
        messages(backend).some(
          (event) =>
            event.fromAgent === 'gemini-review' &&
            event.toAgent === 'claude-dev' &&
            event.message?.includes('Review please'),
        ),
      ).toBe(false);
    });

    it('every running cligent answers a broadcast', async () => {
      backend.stopAgent(agentNamed(backend, 'gemini-review'));
      const result = await api<{ delivered: string[]; failed: string[] }>(
        backend,
        `/projects/${DEMO_PROJECT_ID}/broadcast`,
        'POST',
        { text: 'Freeze merges until the staging test passes.' },
      );
      expect(result.body).toEqual({
        delivered: ['claude-dev', 'codex-dev'],
        failed: ['gemini-review'],
      });

      vi.advanceTimersByTime(DEMO_REPLY_DELAY_MS * 3);
      const replies = messages(backend).filter((event) => event.toAgent === 'You');
      expect(replies.map((event) => event.fromAgent).sort()).toEqual(['claude-dev', 'codex-dev']);
    });
  });

  describe('scripted session', () => {
    it('streams terminal output and logs messages as the script runs', async () => {
      const socket = backend.openSocket();
      const frames: WSServerMessage[] = [];
      socket.addEventListener('message', (event) =>
        frames.push(JSON.parse(event.data) as WSServerMessage),
      );
      await flush();
      socket.send(JSON.stringify({ agentId: 'demo-claude-dev', type: 'terminal:attach' }));
      await flush();
      expect(frames[0]).toMatchObject({ agentId: 'demo-claude-dev', type: 'terminal:output' });

      const before = messages(backend).length;
      backend.start();
      vi.advanceTimersByTime(DEMO_STORY_START_MS + 30_000);
      await flush();

      expect(messages(backend).length).toBeGreaterThan(before);
      expect(frames.filter((frame) => frame.type === 'terminal:output').length).toBeGreaterThan(3);
      expect(frames.some((frame) => frame.type === 'activity')).toBe(true);
      expect(
        frames.every(
          (frame) => frame.type !== 'terminal:output' || frame.agentId === 'demo-claude-dev',
        ),
      ).toBe(true);
    });

    it('keeps looping', () => {
      backend.start();
      vi.advanceTimersByTime(10 * 60_000);
      const prs = new Set(
        messages(backend)
          .map((event) => /PR #(\d+)/.exec(event.message ?? '')?.[1])
          .filter(Boolean),
      );
      expect(prs.size).toBeGreaterThan(2);
    });

    it('answers typing with a read-only notice, once per burst', async () => {
      const socket = backend.openSocket();
      const frames: WSServerMessage[] = [];
      socket.addEventListener('message', (event) =>
        frames.push(JSON.parse(event.data) as WSServerMessage),
      );
      await flush();
      socket.send(JSON.stringify({ agentId: 'demo-codex-dev', type: 'terminal:attach' }));
      await flush();
      frames.length = 0;

      socket.send(JSON.stringify({ agentId: 'demo-codex-dev', data: 'l', type: 'terminal:input' }));
      socket.send(JSON.stringify({ agentId: 'demo-codex-dev', data: 's', type: 'terminal:input' }));
      await flush();

      const notices = frames.filter(
        (frame) => frame.type === 'terminal:output' && frame.data.includes('read-only'),
      );
      expect(notices).toHaveLength(1);
      expect(notices[0].type === 'terminal:output' && notices[0].data).toContain(
        'https://example.test/signup',
      );
    });

    it('The Chief Mate answers with the team status', async () => {
      const socket = backend.openSocket();
      const frames: WSServerMessage[] = [];
      socket.addEventListener('message', (event) =>
        frames.push(JSON.parse(event.data) as WSServerMessage),
      );
      await flush();
      socket.send(JSON.stringify({ message: 'Who is working?', type: 'brain:send' }));
      vi.advanceTimersByTime(2_000);
      await flush();

      const last = backend.state.brain.messages[backend.state.brain.messages.length - 1];
      expect(last.role).toBe('assistant');
      expect(last.text).toContain('claude-dev');
      expect(backend.state.brain.status).toBe('idle');
    });
  });
});

describe('demo mode network boundary', () => {
  let backend: DemoBackend;
  const fetchSpy = vi.fn(() => {
    throw new Error('fetch must not be called in demo mode');
  });
  const webSocketSpy = vi.fn(() => {
    throw new Error('WebSocket must not be opened in demo mode');
  });
  const eventSourceSpy = vi.fn(() => {
    throw new Error('EventSource must not be opened in demo mode');
  });

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('WebSocket', webSocketSpy);
    vi.stubGlobal('EventSource', eventSourceSpy);
    vi.stubGlobal('window', globalThis);
    backend = new DemoBackend();
    installTransport(backend);
  });

  afterEach(() => {
    webSocketClient.disconnect();
    uninstallTransport(backend);
    backend.stop();
    vi.unstubAllGlobals();
  });

  it('serves REST, GraphQL, account calls and the socket from memory', async () => {
    const projects = await apiRequest<Project[]>('/projects');
    expect(projects[0].id).toBe(DEMO_PROJECT_ID);

    const summaries = await fetchProjectAgentSummaries([DEMO_PROJECT_ID]);
    expect(summaries[DEMO_PROJECT_ID]).toEqual({ alive: 3, total: 3 });

    const me = await fetchMe();
    expect(me?.workspace.state).toBe('running');

    const output: string[] = [];
    const unsubscribe = webSocketClient.subscribe('terminal:output', (message) =>
      output.push(message.data),
    );
    webSocketClient.send({ agentId: 'demo-gemini-review', type: 'terminal:attach' });
    await flush();
    await flush();
    unsubscribe();

    expect(webSocketClient.getStatus()).toBe('open');
    expect(output.join('')).toContain('Gemini CLI');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(webSocketSpy).not.toHaveBeenCalled();
    expect(eventSourceSpy).not.toHaveBeenCalled();
  });

  it('turns unknown endpoints into API errors, not network calls', async () => {
    await expect(apiRequest('/nothing-here')).rejects.toMatchObject({ status: 404 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('demo MCP traces', () => {
  let backend: DemoBackend;

  beforeEach(() => {
    vi.useFakeTimers();
    backend = new DemoBackend({ signupUrl: 'https://example.test/signup' });
  });

  afterEach(() => {
    backend.stop();
    vi.useRealTimers();
  });

  it('starts with traces for the seeded message history, from MCP-capable cligents only', () => {
    const log = backend.mcpLog(DEMO_PROJECT_ID);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((trace) => trace.from.cli !== 'gemini')).toBe(true);
  });

  it('records list_teammates then message_agent, framed like the real server', () => {
    const claude = agentNamed(backend, 'claude-dev');
    const codex = agentNamed(backend, 'codex-dev');
    claude.status = 'idle';
    codex.status = 'idle';
    const seen = vi.fn();
    const unsubscribe = backend.onMcpTrace(seen);
    const before = backend.mcpLog(DEMO_PROJECT_ID).length;

    expect(backend.runMcpExchange(claude, codex, 'Is the orders API ready?')).toBe(true);

    const [send, list] = backend.mcpLog(DEMO_PROJECT_ID);
    expect(backend.mcpLog(DEMO_PROJECT_ID).length).toBe(before + 2);
    expect(seen).toHaveBeenCalledTimes(2);
    expect(list.tool).toBe('list_teammates');
    expect(list.hub.path).toBe(`/api/projects/${DEMO_PROJECT_ID}/agents/${claude.id}/teammates`);
    expect(send.request).toMatchObject({
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { arguments: { message: 'Is the orders API ready?', target: 'codex-dev' }, name: 'message_agent' },
    });
    expect(send.hub.body).toEqual({
      fromAgentId: claude.id,
      fromAgentName: 'claude-dev',
      message: 'Is the orders API ready?',
      target: 'codex-dev',
    });
    expect(send.response).toMatchObject({
      result: { content: [{ text: 'Message delivered to codex-dev.', type: 'text' }] },
    });

    vi.advanceTimersByTime(DEMO_REPLY_DELAY_MS);
    const reply = backend.mcpLog(DEMO_PROJECT_ID)[0];
    expect(reply.from.name).toBe('codex-dev');
    expect(reply.to).toBe('claude-dev');
    unsubscribe();
  });

  it('refuses an exchange from a stopped or Gemini cligent', () => {
    const claude = agentNamed(backend, 'claude-dev');
    const gemini = agentNamed(backend, 'gemini-review');
    gemini.status = 'idle';
    expect(backend.runMcpExchange(gemini, claude, 'hi')).toBe(false);
    claude.status = 'stopped';
    expect(backend.runMcpExchange(claude, gemini, 'hi')).toBe(false);
  });

  it('reports a stopped recipient the way the real server does', () => {
    const claude = agentNamed(backend, 'claude-dev');
    const codex = agentNamed(backend, 'codex-dev');
    claude.status = 'idle';
    codex.status = 'stopped';
    backend.runMcpExchange(claude, codex, 'ping');
    expect(backend.mcpLog(DEMO_PROJECT_ID)[0].response).toMatchObject({
      result: {
        content: [
          {
            text: 'NOT delivered: codex-dev is not running, and Termates does not queue messages. Tell the user.',
          },
        ],
      },
    });
  });
});
