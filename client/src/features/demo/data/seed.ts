import type { ActivityEvent, Agent, BrainState, Project, SharedContent } from '@/types';
import type { UsageSummary } from '@/features/voice';

import { ansi } from '../backend/ansi';
import { DEMO_PROJECT_ID } from '../constants';
import { bootScreen, promptLine, say, tool } from './cliChrome';

const MINUTE = 60_000;

export const DEMO_COMPANY = 'Fernhollow Supply Co.';
export const DEMO_ROOT = '/workspace/fernhollow/checkout';

export interface DemoSeed {
  projects: Project[];
  agents: Agent[];
  content: SharedContent[];
  wiki: SharedContent[];
  activity: ActivityEvent[];
  scrollback: Record<string, string>;
  brain: BrainState;
  usage: UsageSummary;
}

const ago = (now: number, minutes: number): string =>
  new Date(now - minutes * MINUTE).toISOString();
const ahead = (now: number, minutes: number): string =>
  new Date(now + minutes * MINUTE).toISOString();

const CHECKOUT_API = `# Checkout API contract

Owner: codex-dev · Reviewed by: gemini-review

## POST /api/payments

Request

\`\`\`json
{ "orderId": "ord_7f3k", "method": "card", "token": "tok_test_4242" }
\`\`\`

Response 201

\`\`\`json
{ "paymentId": "pay_19ab", "status": "authorized", "amountMinor": 4899, "currency": "USD" }
\`\`\`

## GET /api/orders/:id/summary

Returns line items, shipping and tax. All money is integer minor units.
`;

const RELEASE_CHECKLIST = `# Release checklist · checkout v2

- [x] Feature flag \`checkout_v2\` created, off by default
- [x] Payment step behind the flag
- [ ] Inline error states for declined cards
- [ ] Order summary switched to minor units
- [ ] Review sign-off from gemini-review
- [ ] Staging smoke test (cart → paid order)
`;

const SPRINT_NOTES = `# Sprint notes

**Goal:** ship the new three-step checkout to 10% of traffic.

- Frontend (claude-dev): payment step, order summary, error states
- Backend (codex-dev): payments endpoint, totals in minor units
- Review (gemini-review): every PR, plus accessibility pass on forms

Open question: do we keep guest checkout in v2? Decision: yes, see wiki.
`;

const WIKI_INDEX = `# Checkout revamp · project memory

Shared memory for every cligent on this project. Read this first.

- [Architecture](architecture.md): how the web app, API and payment provider fit together
- [Decisions](decisions.md): what we chose and why
- [Conventions](conventions.md): code style, tests and commit rules
`;

const WIKI_ARCHITECTURE = `# Architecture

\`\`\`
web/ (React, Vite)  →  api/ (Node, Express)  →  payment provider (sandbox)
                          ↘ orders DB (Postgres)
\`\`\`

- The web app never talks to the payment provider directly; it sends a card token to \`POST /api/payments\`.
- Order totals are computed only on the server. The client renders what it is given.
- Feature flag \`checkout_v2\` gates the new flow per session.
`;

const WIKI_DECISIONS = `# Decisions

## 2026-12-18 · Keep guest checkout
Guest checkout stays in v2. About 40% of orders last quarter were guests.

## 2026-12-20 · One page per step
Cart, shipping and payment are separate routes, so the back button works and analytics can see drop-off per step.
`;

const WIKI_CONVENTIONS = `# Conventions

- TypeScript strict mode, no \`any\`.
- Every API change updates \`shared/specs/checkout-api.md\` in the same PR.
- Tests: \`npm test\` must pass before a cligent asks for review.
- Commits: \`area: what changed\`, for example \`checkout: inline payment errors\`.
`;

const file = (
  now: number,
  filename: string,
  content: string,
  createdBy: string,
  minutes: number,
): SharedContent => ({
  content,
  createdBy,
  filename,
  id: `demo-file-${filename}`,
  projectId: DEMO_PROJECT_ID,
  updatedAt: ago(now, minutes),
});

const agentScrollback = (agent: Agent): string => {
  if (agent.cli === 'claude') {
    return [
      bootScreen(agent),
      promptLine(
        agent.cli,
        'Build the new payment step for checkout v2. Follow shared/specs/checkout-api.md.',
      ),
      tool(agent.cli, 'Read(src/checkout/CartStep.tsx)', 'Read 168 lines'),
      tool(agent.cli, 'Write(src/checkout/PaymentStep.tsx)', 'Wrote 176 lines'),
      tool(
        agent.cli,
        'Bash(npm test -- checkout)',
        `${ansi.green('PASS')} src/checkout/CartStep.test.tsx`,
        `${ansi.green('PASS')} src/checkout/PaymentStep.test.tsx`,
        'Tests: 36 passed, 36 total',
      ),
      say(agent.cli, 'The payment step renders behind the checkout_v2 flag. Next: error states.'),
    ].join('');
  }

  if (agent.cli === 'codex') {
    return [
      bootScreen(agent),
      promptLine(agent.cli, 'Add POST /api/payments and keep the contract in shared/specs.'),
      tool(agent.cli, 'Explored', 'Read api/src/routes/orders.ts, api/src/payments/provider.ts'),
      tool(agent.cli, 'Edited api/src/routes/payments.ts (+88 -0)'),
      tool(agent.cli, 'Ran npm run test:api', `${ansi.green('✓')} 29 passed (1.9s)`),
      say(
        agent.cli,
        'Endpoint is live on the dev server. Contract updated in shared/specs/checkout-api.md.',
      ),
    ].join('');
  }

  return [
    bootScreen(agent),
    promptLine(agent.cli, 'Review every checkout PR. Write notes to shared/review/.'),
    tool(agent.cli, 'ReadFolder shared/', 'Listed 3 files'),
    say(agent.cli, 'Watching for review requests from teammates.'),
  ].join('');
};

export const createDemoSeed = (now: number = Date.now()): DemoSeed => {
  const project: Project = {
    createdAt: ago(now, 60 * 26),
    cwd: DEMO_ROOT,
    description: `${DEMO_COMPANY}: new three-step checkout`,
    id: DEMO_PROJECT_ID,
    name: 'Checkout revamp',
  };

  const agents: Agent[] = [
    {
      cli: 'claude',
      cwd: `${DEMO_ROOT}/web`,
      id: 'demo-claude-dev',
      name: 'claude-dev',
      pid: 41822,
      projectId: DEMO_PROJECT_ID,
      role: 'frontend',
      status: 'running',
    },
    {
      cli: 'codex',
      cwd: `${DEMO_ROOT}/api`,
      id: 'demo-codex-dev',
      name: 'codex-dev',
      pid: 41857,
      projectId: DEMO_PROJECT_ID,
      role: 'backend',
      status: 'running',
    },
    {
      cli: 'gemini',
      cwd: DEMO_ROOT,
      id: 'demo-gemini-review',
      name: 'gemini-review',
      pid: 41903,
      projectId: DEMO_PROJECT_ID,
      role: 'reviewer',
      status: 'idle',
    },
  ];

  const content = [
    file(now, 'specs/checkout-api.md', CHECKOUT_API, 'codex-dev', 48),
    file(now, 'release-checklist.md', RELEASE_CHECKLIST, 'user', 95),
    file(now, 'notes/sprint-notes.md', SPRINT_NOTES, 'user', 140),
  ];

  const wiki = [
    file(now, '_index.md', WIKI_INDEX, 'user', 60 * 20),
    file(now, 'architecture.md', WIKI_ARCHITECTURE, 'codex-dev', 60 * 19),
    file(now, 'decisions.md', WIKI_DECISIONS, 'gemini-review', 60 * 6),
    file(now, 'conventions.md', WIKI_CONVENTIONS, 'claude-dev', 60 * 5),
  ].map((entry) => ({ ...entry, id: `demo-wiki-${entry.filename}` }));

  const event = (
    id: number,
    minutes: number,
    fields: Omit<ActivityEvent, 'id' | 'projectId' | 'timestamp'>,
  ): ActivityEvent => ({
    ...fields,
    id: `demo-seed-${id}`,
    projectId: DEMO_PROJECT_ID,
    timestamp: ago(now, minutes),
  });

  const message = (id: number, minutes: number, from: string, to: string, text: string) =>
    event(id, minutes, {
      agentName: from,
      detail: `${from} → ${to}: ${text.slice(0, 120)}`,
      event: 'agent:message',
      fromAgent: from,
      message: text,
      toAgent: to,
    });

  const activity: ActivityEvent[] = [
    event(1, 150, {
      agentId: 'demo-codex-dev',
      agentName: 'codex-dev',
      detail: 'codex-dev started',
      event: 'agent:started',
    }),
    event(2, 149, {
      agentId: 'demo-claude-dev',
      agentName: 'claude-dev',
      detail: 'claude-dev started',
      event: 'agent:started',
    }),
    event(3, 148, {
      agentId: 'demo-gemini-review',
      agentName: 'gemini-review',
      detail: 'gemini-review started',
      event: 'agent:started',
    }),
    event(4, 140, {
      agentName: 'user',
      detail: 'Created notes/sprint-notes.md',
      event: 'content:created',
    }),
    event(5, 95, {
      agentName: 'user',
      detail: 'Created release-checklist.md',
      event: 'content:created',
    }),
    message(
      6,
      72,
      'claude-dev',
      'codex-dev',
      'Is the payments endpoint returning amounts as floats or integers?',
    ),
    message(
      7,
      71,
      'codex-dev',
      'claude-dev',
      'Integers, minor units. 4899 means $48.99. The currency field is always present.',
    ),
    event(8, 48, {
      agentId: 'demo-codex-dev',
      agentName: 'codex-dev',
      detail: 'Modified specs/checkout-api.md',
      event: 'content:modified',
    }),
    message(
      9,
      44,
      'codex-dev',
      'gemini-review',
      'POST /api/payments is ready for review. Contract is in shared/specs/checkout-api.md.',
    ),
    message(
      10,
      39,
      'gemini-review',
      'codex-dev',
      'Approved. Small ask: log the provider request id so support can trace failed payments.',
    ),
    message(
      11,
      37,
      'codex-dev',
      'gemini-review',
      'Done, every payment log line now carries providerRequestId.',
    ),
    event(12, 30, {
      agentName: 'user',
      detail:
        'Sent to everyone: "Target is 10% of traffic by Friday. Flag stays off in prod until review sign-off."',
      event: 'user:input',
    }),
    message(
      13,
      22,
      'claude-dev',
      'gemini-review',
      'Payment step is up behind checkout_v2. Could you do an accessibility pass on the card form?',
    ),
    message(
      14,
      18,
      'gemini-review',
      'claude-dev',
      'Two fixes: the expiry field needs an aria-describedby for its format hint, and the error text must not rely on colour only.',
    ),
    message(15, 15, 'claude-dev', 'gemini-review', 'Both fixed and covered by tests. Thanks!'),
  ];

  const scrollback = Object.fromEntries(agents.map((agent) => [agent.id, agentScrollback(agent)]));

  const brain: BrainState = {
    conversations: [
      {
        id: 'demo-chief-mate-1',
        messageCount: 2,
        title: 'Checkout status',
        updatedAt: ago(now, 25),
      },
    ],
    currentId: 'demo-chief-mate-1',
    engine: 'claude',
    engines: [
      { available: true, id: 'claude', label: 'Claude' },
      { available: true, id: 'codex', label: 'Codex' },
      { available: true, id: 'gemini', label: 'Gemini' },
    ],
    messages: [
      {
        id: 'demo-chief-mate-m1',
        role: 'user',
        text: 'Where are we on checkout v2?',
        ts: ago(now, 26),
      },
      {
        id: 'demo-chief-mate-m2',
        role: 'assistant',
        text: 'The payments endpoint is merged and reviewed. claude-dev has the payment step working behind the flag and is moving on to error states. Nothing is blocked.',
        ts: ago(now, 25),
      },
    ],
    model: '',
    status: 'idle',
  };

  const usage: UsageSummary = {
    claude: {
      session: { resetsAt: ahead(now, 134), utilization: 38 },
      updatedAt: ago(now, 1),
      week: { resetsAt: ahead(now, 60 * 24 * 3), utilization: 22 },
    },
    codex: {
      session: { resetsAt: ahead(now, 171), utilization: 27 },
      updatedAt: ago(now, 2),
      week: { resetsAt: ahead(now, 60 * 24 * 4), utilization: 16 },
    },
    gemini: {
      session: { resetsAt: ahead(now, 60 * 9), utilization: 11 },
      updatedAt: ago(now, 3),
      week: null,
    },
  };

  return {
    activity,
    agents,
    brain,
    content,
    projects: [project],
    scrollback,
    usage,
    wiki,
  };
};
