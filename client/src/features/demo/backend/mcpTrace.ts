import type { Agent } from '@/types';

import type { DemoMcpTrace } from '../types';

/** Newest traces kept per backend; older ones drop off. */
export const DEMO_MCP_TRACE_LIMIT = 40;

/**
 * Only Claude Code and Codex cligents load the termates MCP server today.
 * Gemini cligents receive messages but cannot send them over MCP.
 */
export const canCallMcp = (agent: Agent): boolean => agent.cli !== 'gemini';

const deliveredText = (to: string, delivered: boolean): string =>
  delivered
    ? `Message delivered to ${to}.`
    : `NOT delivered: ${to} is not running, and Termates does not queue messages. Tell the user.`;

interface TraceInput {
  id: string;
  rpcId: number;
  ts: string;
  from: Agent;
}

/** The exact frames the real termates MCP server exchanges for message_agent. */
export const messageAgentTrace = (
  base: TraceInput,
  to: Agent,
  message: string,
): DemoMcpTrace => {
  const delivered = to.status !== 'stopped';
  const resultText = deliveredText(to.name, delivered);
  return {
    from: { cli: base.from.cli, name: base.from.name },
    hub: {
      body: {
        fromAgentId: base.from.id,
        fromAgentName: base.from.name,
        message,
        target: to.name,
      },
      method: 'POST',
      path: `/api/projects/${base.from.projectId}/messages`,
      response: { delivered, toAgentId: to.id, toAgentName: to.name },
      status: 200,
    },
    id: base.id,
    isError: false,
    projectId: base.from.projectId,
    request: {
      id: base.rpcId,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { arguments: { message, target: to.name }, name: 'message_agent' },
    },
    response: {
      id: base.rpcId,
      jsonrpc: '2.0',
      result: { content: [{ text: resultText, type: 'text' }] },
    },
    to: to.name,
    tool: 'message_agent',
    ts: base.ts,
  };
};

export const listTeammatesTrace = (base: TraceInput, teammates: Agent[]): DemoMcpTrace => {
  const lines = teammates.map(
    (agent) => `- ${agent.name} (${agent.cli}, ${agent.status})${agent.role ? ` — ${agent.role}` : ''}`,
  );
  const resultText = lines.length ? `Teammates:\n${lines.join('\n')}` : 'No teammates in this project.';
  return {
    from: { cli: base.from.cli, name: base.from.name },
    hub: {
      method: 'GET',
      path: `/api/projects/${base.from.projectId}/agents/${base.from.id}/teammates`,
      response: {
        self: { id: base.from.id, name: base.from.name, role: base.from.role },
        teammates: teammates.map(({ cli, id, name, role, status }) => ({
          cli,
          id,
          name,
          role,
          status,
        })),
      },
      status: 200,
    },
    id: base.id,
    isError: false,
    projectId: base.from.projectId,
    request: {
      id: base.rpcId,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { arguments: {}, name: 'list_teammates' },
    },
    response: {
      id: base.rpcId,
      jsonrpc: '2.0',
      result: { content: [{ text: resultText, type: 'text' }] },
    },
    tool: 'list_teammates',
    ts: base.ts,
  };
};
