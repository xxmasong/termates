import { PLANS, type PlanId } from '@/constants';
import type { Agent, Project } from '@/types';

import type { DemoResult } from '../types';
import type { DemoBackend } from './DemoBackend';

const ok = (body?: unknown): DemoResult => ({ body, status: body === undefined ? 204 : 200 });
const created = (body: unknown): DemoResult => ({ body, status: 201 });
const fail = (status: number, error: string, extra?: Record<string, unknown>): DemoResult => ({
  body: { error, ...extra },
  status,
});

const NOT_IN_DEMO = 'Not available in the demo.';

const EDITABLE_AGENT_FIELDS: readonly string[] = [
  'autocompact',
  'cwd',
  'effort',
  'flags',
  'model',
  'name',
  'permissionMode',
  'role',
  'thinking',
];

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const decodePath = (segments: string[]): string =>
  segments.map((segment) => decodeURIComponent(segment)).join('/');

const me = (backend: DemoBackend) => {
  const plan = PLANS.find((entry) => entry.id === backend.planId) ?? PLANS[0];
  return {
    plan: { id: plan.id, maxAgents: plan.maxAgents, maxProjects: plan.maxProjects },
    user: {
      avatarUrl: null,
      email: 'guest@demo.termates.example',
      name: 'Demo guest',
      role: 'user',
    },
    workspace: { state: 'running' },
  };
};

const cliAuth = (account: string, plan: string, loginCommand: string) => ({
  account,
  canLogout: false,
  expired: false,
  expiresAt: null,
  loggedIn: true,
  loginCommand,
  plan,
});

/** /auth/* on the control plane: the signed-in account, its plan and usage. */
const routeAccount = (
  backend: DemoBackend,
  method: string,
  path: string,
  body: unknown,
): DemoResult => {
  if (path === '/auth/me' && method === 'GET') return ok(me(backend));
  if (path === '/auth/usage' && method === 'GET') {
    return ok({ agents: backend.state.agents.length, projects: backend.state.projects.length });
  }
  if (path === '/auth/plan' && method === 'POST') {
    const next = text(asRecord(body).plan) as PlanId;
    if (PLANS.some((plan) => plan.id === next)) backend.planId = next;
    return ok(me(backend));
  }
  if ((path === '/auth/logout' || path === '/auth/logout-all') && method === 'POST') return ok();
  if (path === '/auth/config') return ok({ configured: false, signupMode: 'invite' });
  return fail(404, NOT_IN_DEMO);
};

const routeProjects = (
  backend: DemoBackend,
  method: string,
  segments: string[],
  url: URL,
  body: unknown,
): DemoResult => {
  const [, projectId, section, ...rest] = segments;
  const input = asRecord(body);

  if (!projectId) {
    if (method === 'GET') return ok(backend.state.projects);
    if (method === 'POST') {
      const name = text(input.name);
      if (!name) return fail(400, 'Project name is required.');
      const project: Project = {
        createdAt: new Date().toISOString(),
        cwd: text(input.cwd) || `/workspace/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        description: text(input.description) || undefined,
        id: backend.nextId('demo-project'),
        name,
      };
      backend.state.projects.push(project);
      backend.orgChanged();
      return created(project);
    }
    return fail(405, NOT_IN_DEMO);
  }

  const project = backend.project(projectId);
  if (!project) return fail(404, 'Project not found.');

  if (!section) {
    if (method === 'PUT') {
      Object.assign(project, {
        cwd: text(input.cwd) || project.cwd,
        description:
          typeof input.description === 'string' ? input.description : project.description,
        name: text(input.name) || project.name,
      });
      backend.orgChanged();
      return ok(project);
    }
    if (method === 'DELETE') {
      backend.state.projects = backend.state.projects.filter((item) => item.id !== projectId);
      backend.state.agents = backend.state.agents.filter((agent) => agent.projectId !== projectId);
      backend.state.content = backend.state.content.filter((file) => file.projectId !== projectId);
      backend.state.wiki = backend.state.wiki.filter((file) => file.projectId !== projectId);
      backend.orgChanged();
      return ok();
    }
    return method === 'GET' ? ok(project) : fail(405, NOT_IN_DEMO);
  }

  if (section === 'agents') return routeAgents(backend, method, project, rest, input);
  if (section === 'content') return routeContent(backend, method, project, rest, input);
  if (section === 'wiki') return routeWiki(backend, method, project, rest, input);

  if (section === 'messages' && method === 'POST') {
    const from = backend.agent(text(input.fromAgentId));
    const to = backend.agentByName(project.id, text(input.target));
    const message = text(input.message);
    if (!from || !to) return fail(404, 'Teammate not found.');
    if (!message) return fail(400, 'message required');
    const delivered = backend.sendMessage(from, to, message);
    return ok({ delivered, toAgentId: to.id, toAgentName: to.name });
  }

  if (section === 'broadcast' && method === 'POST') {
    const message = text(input.text);
    if (!message) return fail(400, 'text required');
    return ok(backend.broadcast(project.id, message));
  }

  return fail(404, NOT_IN_DEMO, { path: url.pathname });
};

const routeAgents = (
  backend: DemoBackend,
  method: string,
  project: Project,
  rest: string[],
  input: Record<string, unknown>,
): DemoResult => {
  const [agentId, action] = rest;

  if (!agentId) {
    if (method === 'GET') return ok(backend.agentsOf(project.id));
    if (method !== 'POST') return fail(405, NOT_IN_DEMO);
    const name = text(input.name);
    if (!name) return fail(400, 'Agent name is required.');
    if (backend.agentByName(project.id, name)) {
      return fail(409, `A cligent named "${name}" already exists in this project.`);
    }
    const cli =
      (['claude', 'codex', 'gemini'] as const).find((entry) => entry === input.cli) ?? 'claude';
    const agent: Agent = {
      cli,
      cwd: text(input.cwd) || project.cwd,
      flags: asRecord(input.flags) as Agent['flags'],
      id: backend.nextId('demo-agent'),
      name,
      projectId: project.id,
      role: text(input.role) || undefined,
      status: 'stopped',
    };
    backend.addAgent(agent);
    return created(agent);
  }

  if (agentId === 'previews' && method === 'GET') return ok(backend.previews(project.id));

  const agent = backend.agent(agentId);
  if (!agent || agent.projectId !== project.id) return fail(404, 'Agent not found.');

  if (!action) {
    if (method === 'GET') return ok(agent);
    if (method === 'PUT') {
      const patch = Object.fromEntries(
        Object.entries(input).filter(([key]) => EDITABLE_AGENT_FIELDS.includes(key)),
      );
      Object.assign(agent, patch);
      return ok(agent);
    }
    if (method === 'DELETE') {
      backend.stopAgent(agent);
      backend.removeAgent(agent);
      return ok();
    }
    return fail(405, NOT_IN_DEMO);
  }

  if (action === 'teammates' && method === 'GET') {
    return ok({
      self: { id: agent.id, name: agent.name, role: agent.role },
      teammates: backend
        .agentsOf(project.id)
        .filter((item) => item.id !== agent.id)
        .map(({ cli, id, name, role, status }) => ({ cli, id, name, role, status })),
    });
  }

  if (method !== 'POST') return fail(405, NOT_IN_DEMO);
  if (action === 'start') {
    backend.startAgent(agent);
    return ok({ status: 'running' });
  }
  if (action === 'stop') {
    backend.stopAgent(agent);
    return ok({ status: 'stopped' });
  }
  if (action === 'restart') {
    backend.restartAgent(agent);
    return ok({ status: 'restarting' });
  }
  return fail(404, NOT_IN_DEMO);
};

const routeContent = (
  backend: DemoBackend,
  method: string,
  project: Project,
  rest: string[],
  input: Record<string, unknown>,
): DemoResult => {
  const files = () => backend.state.content.filter((file) => file.projectId === project.id);

  if (rest.length === 0) {
    if (method === 'GET') return ok(files());
    if (method !== 'POST') return fail(405, NOT_IN_DEMO);
    const filename = text(input.filename);
    if (!filename) return fail(400, 'filename required');
    if (files().some((file) => file.filename === filename))
      return fail(409, 'File already exists.');
    const author = text(input.createdBy) || 'user';
    return created(backend.saveFile(project.id, filename, String(input.content ?? ''), author));
  }

  const filename = decodePath(rest);
  const existing = files().find((file) => file.filename === filename);
  if (method === 'GET') return existing ? ok(existing) : fail(404, 'File not found.');
  if (method === 'PUT') {
    if (!existing) return fail(404, 'File not found.');
    return ok(backend.saveFile(project.id, filename, String(input.content ?? ''), 'user'));
  }
  if (method === 'DELETE') {
    return backend.deleteFile(project.id, filename) ? ok() : fail(404, 'File not found.');
  }
  return fail(405, NOT_IN_DEMO);
};

const routeWiki = (
  backend: DemoBackend,
  method: string,
  project: Project,
  rest: string[],
  input: Record<string, unknown>,
): DemoResult => {
  const files = () => backend.state.wiki.filter((file) => file.projectId === project.id);
  const [first] = rest;

  if (first === 'status' && rest.length === 1 && method === 'GET') {
    return ok({ initialized: backend.isWikiReady(project.id) });
  }
  if (first === 'initialize' && rest.length === 1 && method === 'POST') {
    backend.initializeWiki(project.id);
    return ok({ initialized: true });
  }
  if (rest.length === 0) return method === 'GET' ? ok(files()) : fail(405, NOT_IN_DEMO);

  const filename = decodePath(rest);
  const existing = files().find((file) => file.filename === filename);
  if (method === 'GET') return existing ? ok(existing) : fail(404, 'Page not found.');
  if (method === 'PUT') {
    return ok(backend.saveFile(project.id, filename, String(input.content ?? ''), 'user', true));
  }
  return fail(405, NOT_IN_DEMO);
};

/** Everything under /api on the workspace server. */
const routeApi = (backend: DemoBackend, method: string, url: URL, body: unknown): DemoResult => {
  const segments = url.pathname
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean);
  const [root, second] = segments;

  if (root === 'projects') return routeProjects(backend, method, segments, url, body);
  if (root === 'activity' && method === 'GET') {
    const projectId = url.searchParams.get('projectId');
    return ok(
      projectId
        ? backend.state.activity.filter((event) => event.projectId === projectId)
        : backend.state.activity,
    );
  }
  if (root === 'usage' && method === 'GET') return ok(backend.state.usage);
  if (root === 'brain' && method === 'GET') return ok(backend.state.brain);
  if (root === 'voice' && second === 'config') {
    return ok(method === 'PUT' ? asRecord(body) : { language: 'en-US', provider: 'browser' });
  }
  if (root === 'voice' && second === 'transcribe') {
    return fail(501, 'Server transcription is off in the demo. Browser dictation still works.');
  }
  if (root === 'auth' && !second && method === 'GET') {
    return ok({
      claude: cliAuth('dev@fernhollow.example', 'Max', 'claude /login'),
      codex: cliAuth('dev@fernhollow.example', 'Plus', 'codex login'),
      gemini: cliAuth('dev@fernhollow.example', 'Free tier', 'gemini'),
    });
  }
  if (root === 'auth' && second && method === 'POST') {
    return ok({ error: 'Signing out is turned off in the demo.', ok: false });
  }
  return fail(404, NOT_IN_DEMO);
};

export const routeRequest = (
  backend: DemoBackend,
  method: string,
  url: URL,
  body: unknown,
): DemoResult => {
  if (url.pathname.startsWith('/api/')) return routeApi(backend, method, url, body);
  if (url.pathname.startsWith('/auth/')) return routeAccount(backend, method, url.pathname, body);
  return fail(404, NOT_IN_DEMO);
};
