import type { BrainState } from '@/types';

export const EMPTY_BRAIN_STATE: BrainState = {
  conversations: [],
  currentId: '',
  engine: 'codex',
  engines: [],
  messages: [],
  model: '',
  status: 'idle',
};

export const CHIEF_MATE_ENGINE_COPY = {
  engineLabel: 'Chief Mate engine',
  modelLabel: 'Chief Mate model',
  defaultModel: 'Model: default',
  notInstalled: (label: string) => `${label} (not installed)`,
  busy: 'Wait for the Chief Mate to finish before switching',
} as const;
