/**
 * Shared tool definitions and input validation for the two stdio MCP servers
 * (`mcp-server.ts` and `chief-mate-mcp-server.ts`).
 *
 * Each tool is declared once: the same field list produces the JSON Schema the
 * client sees in tools/list and the checks run on every tools/call, so the two
 * can never drift apart. Validation errors come back as MCP tool errors
 * (`isError: true`) with a message the calling model can act on.
 */

export interface FieldSpec {
  description: string;
  required?: boolean;
  /** Longest accepted value after trimming. */
  maxLength: number;
  /** When set, the value must be one of these (case-insensitive). */
  enum?: readonly string[];
  /** When true, the value must be an absolute path or start with ~ (home). */
  absolutePath?: boolean;
}

export interface ToolSpec {
  name: string;
  description: string;
  fields: Record<string, FieldSpec>;
}

export interface ToolListing {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: 'string'; description: string; maxLength: number; enum?: string[] }>;
    required?: string[];
    additionalProperties: false;
  };
}

/** Upper bounds shared by both servers. */
export const LIMITS = {
  name: 200,
  message: 32_000,
  path: 1024,
  file: 255,
  description: 2000,
} as const;

export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolInputError';
  }
}

export function toListing(spec: ToolSpec): ToolListing {
  const properties: ToolListing['inputSchema']['properties'] = {};
  const required: string[] = [];
  for (const [key, field] of Object.entries(spec.fields)) {
    properties[key] = {
      type: 'string',
      description: field.description,
      maxLength: field.maxLength,
      ...(field.enum ? { enum: [...field.enum] } : {}),
    };
    if (field.required) required.push(key);
  }
  return {
    name: spec.name,
    description: spec.description,
    inputSchema: {
      type: 'object',
      properties,
      ...(required.length ? { required } : {}),
      additionalProperties: false,
    },
  };
}

/**
 * Checks raw tool arguments against a spec. Returns trimmed strings, with
 * optional fields that were omitted or blank left out. Throws ToolInputError
 * with one message that lists every problem found.
 */
export function validateArgs(spec: ToolSpec, raw: unknown): Record<string, string> {
  if (raw !== undefined && raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
    throw new ToolInputError(`${spec.name}: arguments must be an object.`);
  }
  const input = (raw ?? {}) as Record<string, unknown>;
  const problems: string[] = [];
  const out: Record<string, string> = {};

  const allowed = Object.keys(spec.fields);
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) {
      problems.push(
        `unknown argument "${key}"` +
          (allowed.length ? ` (allowed: ${allowed.join(', ')})` : ' (this tool takes no arguments)'),
      );
    }
  }

  for (const [key, field] of Object.entries(spec.fields)) {
    const value = input[key];
    if (value === undefined || value === null) {
      if (field.required) problems.push(`"${key}" is required`);
      continue;
    }
    if (typeof value !== 'string') {
      problems.push(`"${key}" must be a string, got ${Array.isArray(value) ? 'array' : typeof value}`);
      continue;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      if (field.required) problems.push(`"${key}" must not be empty`);
      continue;
    }
    if (trimmed.length > field.maxLength) {
      problems.push(`"${key}" is ${trimmed.length} characters; the limit is ${field.maxLength}`);
      continue;
    }
    if (field.enum) {
      const match = field.enum.find((option) => option === trimmed.toLowerCase());
      if (!match) {
        problems.push(`"${key}" must be one of ${field.enum.join(', ')}, got "${trimmed}"`);
        continue;
      }
      out[key] = match;
      continue;
    }
    if (field.absolutePath && !(trimmed.startsWith('/') || trimmed === '~' || trimmed.startsWith('~/'))) {
      problems.push(`"${key}" must be an absolute path (starting with / or ~/), got "${trimmed}"`);
      continue;
    }
    if (/[\u0000]/.test(trimmed)) {
      problems.push(`"${key}" must not contain NUL characters`);
      continue;
    }
    out[key] = trimmed;
  }

  if (problems.length) {
    throw new ToolInputError(`Invalid input for ${spec.name}: ${problems.join('; ')}.`);
  }
  return out;
}

export function textResult(text: string) {
  return { content: [{ type: 'text' as const, text }] };
}

export function errorResult(text: string) {
  return { content: [{ type: 'text' as const, text }], isError: true };
}

/** fetch with an upper-bound timeout so a dead backend never hangs a tool call. */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error(`no answer from ${new URL(url).origin} within ${timeoutMs / 1000}s`);
    const cause = (e as { cause?: { code?: string } }).cause?.code;
    throw new Error(`cannot reach ${new URL(url).origin}${cause ? ` (${cause})` : ''}`);
  } finally {
    clearTimeout(timer);
  }
}
