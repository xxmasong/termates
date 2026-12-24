import type { AgentStatus } from '@/types';

/** One step of a scripted terminal session. Agents are referred to by name. */
export type DemoBeat =
  | { kind: 'print'; agent: string; delay: number; text: string }
  | { kind: 'status'; agent: string; delay: number; status: AgentStatus }
  | { kind: 'message'; from: string; to: string; delay: number; text: string }
  | {
      kind: 'content';
      agent: string;
      delay: number;
      filename: string;
      content: string;
      wiki?: boolean;
    };

export interface DemoReplyContext {
  agentName: string;
  role: string;
  fromName: string;
  text: string;
  turn: number;
}

export interface DemoResult {
  status: number;
  body?: unknown;
}

/** One simulated MCP tool call, framed the way the real termates server sees it. */
export interface DemoMcpTrace {
  id: string;
  projectId: string;
  ts: string;
  tool: 'message_agent' | 'list_teammates';
  from: { name: string; cli: string };
  to?: string;
  /** JSON-RPC request the CLI writes to the MCP server's stdin. */
  request: unknown;
  /** HTTP call the MCP server makes to the Termates web server. */
  hub: { method: 'GET' | 'POST'; path: string; body?: unknown; status: number; response: unknown };
  /** JSON-RPC response the MCP server writes back on stdout. */
  response: unknown;
  isError: boolean;
}
