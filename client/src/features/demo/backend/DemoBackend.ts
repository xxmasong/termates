import type { PlanId } from '@/constants';
import type { Transport } from '@/lib/transport';
import type {
  ActivityEvent,
  Agent,
  AgentStatus,
  BrainMessage,
  BrainState,
  Project,
  SharedContent,
  WSClientMessage,
  WSServerMessage,
} from '@/types';

import {
  DEMO_ACTIVITY_LIMIT,
  DEMO_INPUT_NOTICE_MS,
  DEMO_REPLY_DELAY_MS,
  DEMO_RESTART_MS,
  DEMO_SCROLLBACK_CHARS,
  DEMO_SIGNUP_PATH,
  DEMO_STORY_LOOP_PAUSE_MS,
  DEMO_STORY_START_MS,
  DEMO_TYPING_MS,
} from '../constants';
import {
  bootScreen,
  exitScreen,
  incomingMessage,
  messageCall,
  promptStart,
  readOnlyNotice,
  say,
} from '../data/cliChrome';
import { replyFor } from '../data/replies';
import { createDemoSeed, type DemoSeed } from '../data/seed';
import { buildStory } from '../data/story';
import type { DemoBeat, DemoMcpTrace, DemoResult } from '../types';
import { CRLF, lastLine } from './ansi';
import { DemoSocket } from './DemoSocket';
import {
  DEMO_MCP_TRACE_LIMIT,
  canCallMcp,
  listTeammatesTrace,
  messageAgentTrace,
} from './mcpTrace';
import { routeRequest } from './routes';

type SubscriptionListener = (data: unknown) => void;

const CLI_LABELS: Record<Agent['cli'], string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
};

/** A boot finishes this long after start, then the agent waits for work. */
const BOOT_SETTLE_MS = 1_500;
const CHIEF_MATE_TOOL_MS = 900;
const CHIEF_MATE_ANSWER_MS = 1_600;
const BROADCAST_STAGGER_MS = 1_300;
const USER_NAME = 'You';

const operationName = (query: string, kind: string): string =>
  new RegExp(`${kind}\\s+(\\w+)`).exec(query)?.[1] ?? '';

const json = (status: number, body?: unknown): Response =>
  status === 204 || body === undefined
    ? new Response(null, { status: 204 })
    : new Response(JSON.stringify(body), {
        headers: { 'Content-Type': 'application/json' },
        status,
      });

const readBody = (init?: RequestInit): unknown => {
  if (typeof init?.body !== 'string' || !init.body) return undefined;
  try {
    return JSON.parse(init.body) as unknown;
  } catch {
    return undefined;
  }
};

export interface DemoBackendOptions {
  now?: number;
  /** Shown by the read-only terminal notice. */
  signupUrl?: string;
}

/**
 * The whole Termates server, in memory: projects, cligents, shared files,
 * wiki, messages, activity and The Chief Mate, plus a scripted session that keeps
 * the terminals busy. It implements the transport seam, so the real UI runs on
 * it unchanged and nothing ever leaves the browser.
 */
export class DemoBackend implements Transport {
  readonly state: DemoSeed;

  readonly signupUrl: string;

  planId: PlanId = 'pro';

  private sockets = new Set<DemoSocket>();

  private subscriptions = new Map<string, Set<SubscriptionListener>>();

  private timers = new Set<ReturnType<typeof setTimeout>>();

  private noticeAt = new Map<string, number>();

  private replyTurns = new Map<string, number>();

  private wikiReady = new Set<string>();

  private storyFiles: { spec: string; decisions: string };

  private sequence = 0;

  private running = false;

  private mcpTraces: DemoMcpTrace[] = [];

  private mcpListeners = new Set<() => void>();

  private rpcId = 0;

  constructor(options: DemoBackendOptions = {}) {
    this.state = createDemoSeed(options.now);
    this.signupUrl = options.signupUrl ?? DEMO_SIGNUP_PATH;
    this.state.projects.forEach((project) => this.wikiReady.add(project.id));
    this.seedMcpTraces();
    this.storyFiles = {
      decisions: this.state.wiki.find((file) => file.filename === 'decisions.md')?.content ?? '',
      spec:
        this.state.content.find((file) => file.filename === 'specs/checkout-api.md')?.content ?? '',
    };
  }

  /** Starts the scripted session. Safe to call twice. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.later(DEMO_STORY_START_MS, () => this.playStory(0));
  }

  /** Stops every timer and closes every socket. */
  stop(): void {
    this.running = false;
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    [...this.sockets].forEach((socket) => socket.close());
  }

  // --- Transport -----------------------------------------------------------

  async fetch(input: string, init?: RequestInit): Promise<Response> {
    const url = new URL(input, 'http://demo.local');
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.pathname === '/graphql') {
      return json(200, this.graphql(readBody(init)));
    }

    const result: DemoResult = routeRequest(this, method, url, readBody(init));
    return json(result.status, result.body);
  }

  subscribe(query: string, _variables: unknown, onData: SubscriptionListener): () => void {
    const name = operationName(query, 'subscription');
    const set = this.subscriptions.get(name) ?? new Set<SubscriptionListener>();
    set.add(onData);
    this.subscriptions.set(name, set);
    return () => set.delete(onData);
  }

  openSocket(): DemoSocket {
    const socket = new DemoSocket(
      (from, data) => this.receive(from, data),
      (closed) => this.sockets.delete(closed),
    );
    this.sockets.add(socket);
    return socket;
  }

  // --- Queries -------------------------------------------------------------

  project(projectId: string): Project | undefined {
    return this.state.projects.find((project) => project.id === projectId);
  }

  agentsOf(projectId: string): Agent[] {
    return this.state.agents.filter((agent) => agent.projectId === projectId);
  }

  agent(agentId: string): Agent | undefined {
    return this.state.agents.find((agent) => agent.id === agentId);
  }

  agentByName(projectId: string, nameOrId: string): Agent | undefined {
    return this.agentsOf(projectId).find(
      (agent) => agent.name === nameOrId || agent.id === nameOrId,
    );
  }

  previews(projectId: string): Record<string, string> {
    return Object.fromEntries(
      this.agentsOf(projectId).map((agent) => [
        agent.id,
        lastLine(this.state.scrollback[agent.id] ?? ''),
      ]),
    );
  }

  isWikiReady(projectId: string): boolean {
    return this.wikiReady.has(projectId);
  }

  nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }

  // --- Agents --------------------------------------------------------------

  startAgent(agent: Agent): void {
    if (agent.status !== 'stopped') return;
    agent.pid = 42_000 + Math.floor(Math.random() * 900);
    this.setStatus(agent, 'running');
    this.write(agent.id, bootScreen(agent));
    this.pushActivity({
      agentId: agent.id,
      agentName: agent.name,
      detail: `${agent.name} started`,
      event: 'agent:started',
      projectId: agent.projectId,
    });
    this.later(BOOT_SETTLE_MS, () => {
      if (agent.status === 'running') {
        this.write(agent.id, say(agent.cli, 'Ready. Waiting for a task from you or a teammate.'));
        this.setStatus(agent, 'idle');
      }
    });
  }

  stopAgent(agent: Agent): void {
    if (agent.status === 'stopped') return;
    agent.pid = undefined;
    this.write(agent.id, exitScreen(agent.cli));
    this.setStatus(agent, 'stopped');
    this.pushActivity({
      agentId: agent.id,
      agentName: agent.name,
      detail: `${agent.name} stopped`,
      event: 'agent:stopped',
      projectId: agent.projectId,
    });
  }

  restartAgent(agent: Agent): void {
    this.stopAgent(agent);
    this.later(DEMO_RESTART_MS, () => this.startAgent(agent));
  }

  addAgent(agent: Agent): void {
    this.state.agents.push(agent);
    this.state.scrollback[agent.id] = '';
    this.publish('LiveOrgChanged', { orgChanged: true });
    this.startAgent(agent);
  }

  removeAgent(agent: Agent): void {
    this.state.agents = this.state.agents.filter((item) => item.id !== agent.id);
    this.state.scrollback = Object.fromEntries(
      Object.entries(this.state.scrollback).filter(([agentId]) => agentId !== agent.id),
    );
    this.publish('LiveOrgChanged', { orgChanged: true });
  }

  setStatus(agent: Agent, status: AgentStatus): void {
    if (agent.status === status) return;
    agent.status = status;
    this.emit({ agentId: agent.id, status, type: 'agent:status' });
    this.publish('LiveAgentStatus', { agentStatus: { agentId: agent.id, status } });
  }

  // --- Messages ------------------------------------------------------------

  /** A message the user sends from one cligent to another in the Messages panel. */
  sendMessage(from: Agent, to: Agent, text: string): boolean {
    const delivered = to.status !== 'stopped';
    if (from.status !== 'stopped') {
      this.write(from.id, messageCall(from.cli, to.name, text, delivered));
      this.traceMessage(from, to, text);
    }
    this.recordMessage(from.projectId, from.name, to.name, text);

    if (delivered) {
      this.write(to.id, incomingMessage(to.cli, from.name, text));
      this.setStatus(to, 'running');
      this.later(DEMO_REPLY_DELAY_MS, () => this.reply(to, from.name, text, from));
    }

    return delivered;
  }

  /** The user talks to the whole team; every running cligent answers. */
  broadcast(projectId: string, text: string): { delivered: string[]; failed: string[] } {
    const agents = this.agentsOf(projectId);
    const live = agents.filter((agent) => agent.status !== 'stopped');
    this.pushActivity({
      agentName: 'user',
      detail: `Sent to everyone: "${text.slice(0, 120)}"`,
      event: 'user:input',
      projectId,
    });
    this.recordMessage(projectId, USER_NAME, undefined, text);

    live.forEach((agent, index) => {
      this.typePrompt(agent, text);
      this.setStatus(agent, 'running');
      this.later(DEMO_REPLY_DELAY_MS + index * BROADCAST_STAGGER_MS, () =>
        this.reply(agent, USER_NAME, text),
      );
    });

    return {
      delivered: live.map((agent) => agent.name),
      failed: agents.filter((agent) => agent.status === 'stopped').map((agent) => agent.name),
    };
  }

  private reply(agent: Agent, toName: string, text: string, toAgent?: Agent): void {
    if (agent.status === 'stopped') return;
    const turn = this.replyTurns.get(agent.id) ?? 0;
    this.replyTurns.set(agent.id, turn + 1);
    const answer = replyFor({
      agentName: agent.name,
      fromName: toName,
      role: agent.role ?? '',
      text,
      turn,
    });

    if (toAgent) {
      const delivered = toAgent.status !== 'stopped';
      this.write(agent.id, messageCall(agent.cli, toAgent.name, answer, delivered));
      this.traceMessage(agent, toAgent, answer);
      if (delivered) this.write(toAgent.id, incomingMessage(toAgent.cli, agent.name, answer));
    } else {
      this.write(agent.id, say(agent.cli, answer));
    }

    this.recordMessage(agent.projectId, agent.name, toName, answer);
    this.setStatus(agent, 'idle');
  }

  private recordMessage(
    projectId: string,
    from: string,
    to: string | undefined,
    text: string,
  ): void {
    this.pushActivity({
      agentName: from,
      detail: `${from} → ${to ?? 'everyone'}: ${text.slice(0, 120)}`,
      event: 'agent:message',
      fromAgent: from,
      message: text,
      projectId,
      toAgent: to,
    });
  }

  // --- MCP traces ----------------------------------------------------------

  /** MCP tool calls in one project, newest first. */
  mcpLog(projectId: string): DemoMcpTrace[] {
    return this.mcpTraces.filter((trace) => trace.projectId === projectId);
  }

  /** Every trace, newest first. The array is replaced, never mutated, on change. */
  mcpSnapshot(): readonly DemoMcpTrace[] {
    return this.mcpTraces;
  }

  onMcpTrace(listener: () => void): () => void {
    this.mcpListeners.add(listener);
    return () => {
      this.mcpListeners.delete(listener);
    };
  }

  /**
   * What a cligent does when asked to brief a teammate: list_teammates, then
   * message_agent. The recipient answers with its own message_agent call.
   */
  runMcpExchange(from: Agent, to: Agent, text: string): boolean {
    if (from.status === 'stopped' || !canCallMcp(from)) return false;
    this.pushMcpTrace(
      listTeammatesTrace(
        this.traceBase(from),
        this.agentsOf(from.projectId).filter((agent) => agent.id !== from.id),
      ),
    );
    this.sendMessage(from, to, text);
    return true;
  }

  private traceBase(from: Agent, ts = new Date().toISOString()) {
    this.rpcId += 1;
    return { from, id: this.nextId('demo-mcp'), rpcId: this.rpcId, ts };
  }

  /** The seeded message history came over MCP too, so it has traces from the start. */
  private seedMcpTraces(): void {
    [...this.state.activity]
      .filter((event) => event.event === 'agent:message')
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .forEach((event) => {
        const from = this.agentByName(event.projectId, event.fromAgent ?? '');
        const to = this.agentByName(event.projectId, event.toAgent ?? '');
        if (!from || !to || !canCallMcp(from)) return;
        this.mcpTraces = [
          messageAgentTrace(this.traceBase(from, event.timestamp), to, event.message ?? ''),
          ...this.mcpTraces,
        ].slice(0, DEMO_MCP_TRACE_LIMIT);
      });
  }

  private traceMessage(from: Agent, to: Agent, text: string): void {
    if (!canCallMcp(from)) return;
    this.pushMcpTrace(messageAgentTrace(this.traceBase(from), to, text));
  }

  private pushMcpTrace(trace: DemoMcpTrace): void {
    this.mcpTraces = [trace, ...this.mcpTraces].slice(0, DEMO_MCP_TRACE_LIMIT);
    this.mcpListeners.forEach((listener) => listener());
  }

  // --- Files ---------------------------------------------------------------

  saveFile(
    projectId: string,
    filename: string,
    content: string,
    author: string,
    wiki = false,
  ): SharedContent {
    const list = wiki ? this.state.wiki : this.state.content;
    const existing = list.find(
      (file) => file.projectId === projectId && file.filename === filename,
    );
    const updatedAt = new Date().toISOString();

    if (existing) {
      existing.content = content;
      existing.createdBy = author;
      existing.updatedAt = updatedAt;
    } else {
      list.push({
        content,
        createdBy: author,
        filename,
        id: this.nextId(wiki ? 'demo-wiki' : 'demo-file'),
        projectId,
        updatedAt,
      });
    }

    this.contentChanged(
      projectId,
      filename,
      author,
      existing ? 'content:modified' : 'content:created',
      wiki,
    );
    return list.find(
      (file) => file.projectId === projectId && file.filename === filename,
    ) as SharedContent;
  }

  deleteFile(projectId: string, filename: string): boolean {
    const before = this.state.content.length;
    this.state.content = this.state.content.filter(
      (file) => !(file.projectId === projectId && file.filename === filename),
    );
    if (this.state.content.length === before) return false;
    this.contentChanged(projectId, filename, 'user', 'content:deleted', false);
    return true;
  }

  initializeWiki(projectId: string): void {
    if (this.wikiReady.has(projectId)) return;
    this.wikiReady.add(projectId);
    const name = this.project(projectId)?.name ?? 'Project';
    this.saveFile(
      projectId,
      '_index.md',
      `# ${name} · project memory\n\nShared memory for every cligent on this project.\n`,
      'user',
      true,
    );
  }

  private contentChanged(
    projectId: string,
    filename: string,
    author: string,
    event: 'content:created' | 'content:modified' | 'content:deleted',
    wiki: boolean,
  ): void {
    const verb = {
      'content:created': 'Created',
      'content:deleted': 'Deleted',
      'content:modified': 'Modified',
    }[event];
    this.pushActivity({
      agentId: this.agentByName(projectId, author)?.id,
      agentName: author,
      detail: `${verb} ${wiki ? 'wiki/' : ''}${filename}`,
      event,
      projectId,
    });
    this.emit({ filename, projectId, type: 'content:updated' });
    this.publish('LiveContentUpdated', { contentUpdated: { filename, projectId } });
  }

  // --- Activity ------------------------------------------------------------

  pushActivity(fields: Omit<ActivityEvent, 'id' | 'timestamp'>): ActivityEvent {
    const event: ActivityEvent = {
      ...fields,
      id: this.nextId('demo-live'),
      timestamp: new Date().toISOString(),
    };
    this.state.activity = [event, ...this.state.activity].slice(0, DEMO_ACTIVITY_LIMIT);
    this.emit({ event, type: 'activity' });
    return event;
  }

  orgChanged(): void {
    this.publish('LiveOrgChanged', { orgChanged: true });
  }

  // --- The Chief Mate ----------------------------------------------------------

  private chiefMateMessage(role: BrainMessage['role'], text: string, tool?: string): void {
    const brain = this.state.brain;
    const message: BrainMessage = {
      id: this.nextId('demo-chief-mate'),
      role,
      text,
      tool,
      ts: new Date().toISOString(),
    };
    brain.messages = [...brain.messages, message];
    brain.conversations = brain.conversations.map((conversation) =>
      conversation.id === brain.currentId
        ? { ...conversation, messageCount: brain.messages.length, updatedAt: message.ts }
        : conversation,
    );
    this.emit({
      payload: { conversationId: brain.currentId, kind: 'append', message },
      type: 'brain:event',
    });
  }

  private chiefMateStatus(status: BrainState['status']): void {
    this.state.brain.status = status;
    this.emit({ payload: { kind: 'status', status }, type: 'brain:event' });
  }

  private chiefMateState(): void {
    this.emit({ payload: { kind: 'state', state: this.state.brain }, type: 'brain:event' });
  }

  private chiefMateAnswer(): string {
    const project = this.state.projects[0];
    const team = project ? this.agentsOf(project.id) : [];
    const rows = team.map(
      (agent) =>
        `- ${agent.name} (${agent.role ?? 'cligent'}, ${CLI_LABELS[agent.cli]}): ${agent.status.replace('_', ' ')}`,
    );
    const latest = this.state.activity.find((event) => event.event === 'agent:message');
    const latestLine = latest
      ? `Latest message: ${latest.fromAgent ?? 'someone'} → ${latest.toAgent ?? 'everyone'}: "${(latest.message ?? '').slice(0, 90)}"`
      : 'No messages yet.';

    return [
      `Here is ${project?.name ?? 'the project'} right now:`,
      ...rows,
      '',
      latestLine,
      '',
      'This is the demo, so I can only report on the sample team. In your own workspace I can start cligents, hand them tasks and set up projects for you.',
    ].join('\n');
  }

  private askChiefMate(text: string): void {
    const brain = this.state.brain;
    if (brain.conversations.every((conversation) => conversation.id !== brain.currentId)) {
      brain.conversations = [
        {
          id: brain.currentId,
          messageCount: 0,
          title: text.slice(0, 40),
          updatedAt: new Date().toISOString(),
        },
        ...brain.conversations,
      ];
    }
    this.chiefMateMessage('user', text);
    this.chiefMateStatus('thinking');
    this.later(CHIEF_MATE_TOOL_MS, () => {
      const count = this.state.projects[0] ? this.agentsOf(this.state.projects[0].id).length : 0;
      this.chiefMateMessage('tool', `list_agents → ${count} cligents`, 'list_agents');
    });
    this.later(CHIEF_MATE_ANSWER_MS, () => {
      this.chiefMateMessage('assistant', this.chiefMateAnswer());
      this.chiefMateStatus('idle');
    });
  }

  // --- WebSocket frames ----------------------------------------------------

  private receive(socket: DemoSocket, data: string): void {
    let message: WSClientMessage;
    try {
      message = JSON.parse(data) as WSClientMessage;
    } catch {
      return;
    }

    switch (message.type) {
      case 'terminal:attach': {
        socket.attached.add(message.agentId);
        const scrollback = this.state.scrollback[message.agentId];
        if (scrollback)
          socket.deliver({ agentId: message.agentId, data: scrollback, type: 'terminal:output' });
        return;
      }
      case 'terminal:detach':
        socket.attached.delete(message.agentId);
        return;
      case 'terminal:input':
        this.readOnlyInput(message.agentId);
        return;
      case 'brain:send':
        this.askChiefMate(message.message);
        return;
      case 'brain:new': {
        const brain = this.state.brain;
        brain.currentId = this.nextId('demo-chief-mate-conversation');
        brain.messages = [];
        this.chiefMateState();
        return;
      }
      case 'brain:switch':
      case 'brain:delete':
        this.chiefMateState();
        return;
      case 'brain:abort':
        this.chiefMateStatus('idle');
        return;
      case 'brain:settings':
        this.state.brain.engine = message.engine;
        this.state.brain.model = message.model ?? this.state.brain.model;
        this.chiefMateState();
        return;
      case 'login:start':
        socket.deliver({ data: readOnlyNotice(this.signupUrl), type: 'login:output' });
        return;
      default:
    }
  }

  private readOnlyInput(agentId: string): void {
    const now = Date.now();
    const last = this.noticeAt.get(agentId) ?? 0;
    if (now - last < DEMO_INPUT_NOTICE_MS || !this.state.scrollback[agentId]) return;
    this.noticeAt.set(agentId, now);
    this.write(agentId, readOnlyNotice(this.signupUrl));
  }

  // --- Output --------------------------------------------------------------

  private emit(message: WSServerMessage, filter?: (socket: DemoSocket) => boolean): void {
    this.sockets.forEach((socket) => {
      if (!filter || filter(socket)) socket.deliver(message);
    });
  }

  private publish(name: string, data: unknown): void {
    this.subscriptions.get(name)?.forEach((listener) => listener(data));
  }

  /** Terminal output: kept as scrollback and streamed to attached terminals. */
  write(agentId: string, data: string): void {
    if (this.state.scrollback[agentId] === undefined) return;
    this.state.scrollback[agentId] = `${this.state.scrollback[agentId]}${data}`.slice(
      -DEMO_SCROLLBACK_CHARS,
    );
    this.emit({ agentId, data, type: 'terminal:output' }, (socket) => socket.attached.has(agentId));
  }

  private typePrompt(agent: Agent, text: string): void {
    this.write(agent.id, `${CRLF}${promptStart(agent.cli)}`);
    [...text].forEach((char, index) => {
      this.later((index + 1) * DEMO_TYPING_MS, () => this.write(agent.id, char));
    });
    this.later((text.length + 1) * DEMO_TYPING_MS, () => this.write(agent.id, `${CRLF}${CRLF}`));
  }

  private later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  // --- The scripted session -----------------------------------------------

  private playStory(round: number): void {
    const beats = buildStory(round, this.storyFiles);
    const step = (index: number): void => {
      const beat = beats[index];
      if (!beat) {
        this.later(DEMO_STORY_LOOP_PAUSE_MS, () => this.playStory(round + 1));
        return;
      }
      this.later(beat.delay, () => {
        this.runBeat(beat);
        step(index + 1);
      });
    };
    step(0);
  }

  private storyAgent(name: string): Agent | undefined {
    const project = this.state.projects[0];
    const agent = project ? this.agentByName(project.id, name) : undefined;
    return agent && agent.status !== 'stopped' ? agent : undefined;
  }

  private runBeat(beat: DemoBeat): void {
    if (beat.kind === 'message') {
      const from = this.storyAgent(beat.from);
      const project = this.state.projects[0];
      const to = project ? this.agentByName(project.id, beat.to) : undefined;
      if (!from || !to) return;
      const delivered = to.status !== 'stopped';
      this.write(from.id, messageCall(from.cli, to.name, beat.text, delivered));
      this.traceMessage(from, to, beat.text);
      if (!delivered) return;
      this.write(to.id, incomingMessage(to.cli, from.name, beat.text));
      this.recordMessage(from.projectId, from.name, to.name, beat.text);
      return;
    }

    const agent = this.storyAgent(beat.agent);
    if (!agent) return;

    if (beat.kind === 'print') this.write(agent.id, beat.text);
    else if (beat.kind === 'status') this.setStatus(agent, beat.status);
    else this.saveFile(agent.projectId, beat.filename, beat.content, agent.name, beat.wiki);
  }

  // --- GraphQL -------------------------------------------------------------

  private graphql(body: unknown): unknown {
    const query =
      typeof body === 'object' && body && 'query' in body
        ? String((body as { query: unknown }).query)
        : '';
    if (operationName(query, 'query') === 'ProjectAgentSummaries') {
      return {
        data: {
          projects: this.state.projects.map((project) => ({
            agents: this.agentsOf(project.id).map((agent) => ({ status: agent.status })),
            id: project.id,
          })),
        },
      };
    }
    return { errors: [{ extensions: { status: 404 }, message: 'Not available in the demo.' }] };
  }
}
