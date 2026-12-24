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
