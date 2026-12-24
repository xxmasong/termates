#!/usr/bin/env node
/**
 * Termates MCP Server
 *
 * Provides coding-agent-to-agent messaging via MCP. Spawned as a stdio MCP server
 * per Claude Code / Codex CLI agent session. Each instance is configured with its
 * own identity (project, agent) via command-line args, then forwards tool calls
 * to the Termates backend over HTTP.
 *
 * Args:
 *   --hub    <url>         Termates server URL (default http://127.0.0.1:3200)
 *   --project <projectId>  UUID of the project this agent belongs to
 *   --agent   <agentId>    UUID of this agent
 *   --name    <agentName>  Display name of this agent
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import {
  LIMITS,
  ToolInputError,
  errorResult,
  fetchWithTimeout,
  textResult,
  toListing,
  validateArgs,
  type ToolSpec,
} from './mcp-tools.js';

interface Args {
  hubUrl: string;
  projectId: string;
  agentId: string;
  agentName: string;
}

/** Hub calls are local HTTP; anything slower than this means the hub is down. */
const HUB_TIMEOUT_MS = 10_000;

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const getArg = (name: string): string | undefined => {
    const idx = argv.indexOf(`--${name}`);
    return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : undefined;
  };
  return {
    hubUrl: (getArg('hub') || process.env.TERMATES_HUB_URL || 'http://127.0.0.1:3200').replace(/\/+$/, ''),
    projectId: getArg('project') || process.env.TERMATES_PROJECT_ID || '',
    agentId: getArg('agent') || process.env.TERMATES_AGENT_ID || '',
    agentName: getArg('name') || process.env.TERMATES_AGENT_NAME || 'unknown',
  };
}

const AGENT_TOOLS: ToolSpec[] = [
  {
    name: 'message_agent',
    description:
      'Send a message to another agent (teammate) in this project. ' +
      'Use this to notify, tell, or communicate with another agent, AND to reply ' +
      'to incoming messages. When you receive a "[Message from <name>]:" prompt, ' +
      'you MUST call this tool with target=<name> and your response as the message — ' +
      'that is the only way your reply reaches them. ' +
      'Call list_teammates first if you are unsure who is available.',
    fields: {
      target: {
        description: 'The name of the target agent (case-insensitive). Must be another agent in the same project.',
        required: true,
        maxLength: LIMITS.name,
      },
      message: {
        description: 'The message content to send. Be clear and actionable. Mention file paths if referring to shared content.',
        required: true,
        maxLength: LIMITS.message,
      },
    },
  },
  {
    name: 'list_teammates',
    description:
      'List all other agents in this project that you can send messages to. ' +
      "Returns each teammate's name, role, CLI, and running status. " +
      'Useful when the user mentions a teammate by role (e.g. "the backend") rather than name.',
    fields: {},
  },
];

/** IDs go into URL paths, so only accept the characters Termates generates. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

async function main() {
  const args = parseArgs();
  const identityOk = SAFE_ID.test(args.projectId) && SAFE_ID.test(args.agentId);

  if (!identityOk) {
    console.error('[termates-mcp] Missing or invalid --project / --agent. Tools will return an error.');
  }

  const server = new Server(
    {
      name: 'termates',
      version: '0.2.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: AGENT_TOOLS.map(toListing),
  }));

  const hubJson = async (path: string, init?: RequestInit) => {
    const res = await fetchWithTimeout(
      `${args.hubUrl}${path}`,
      { headers: { 'Content-Type': 'application/json' }, ...init },
      HUB_TIMEOUT_MS,
    );
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { res, body };
  };

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const { name, arguments: toolArgs } = req.params;
    const spec = AGENT_TOOLS.find((tool) => tool.name === name);
    if (!spec) {
      return errorResult(
        `Unknown tool: ${name}. This server has: ${AGENT_TOOLS.map((tool) => tool.name).join(', ')}.`,
      );
    }

    try {
      const input = validateArgs(spec, toolArgs);
      if (!identityOk) {
        return errorResult(
          'This termates MCP server was started without a valid --project and --agent, ' +
            'so it cannot tell who you are. Restart this cligent from Termates.',
        );
      }

      if (name === 'message_agent') {
        const { res, body } = await hubJson(`/api/projects/${args.projectId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            fromAgentId: args.agentId,
            fromAgentName: args.agentName,
            target: input.target,
            message: input.message,
          }),
        });
        if (!res.ok) {
          const errMsg = (body.error as string | undefined) || `HTTP ${res.status}`;
          return errorResult(`Failed to send: ${errMsg}`);
        }
        const delivered = body.delivered === true;
        const to = (body.toAgentName as string | undefined) || input.target;
        return textResult(
          delivered
            ? `Message delivered to ${to}.`
            : `NOT delivered: ${to} is not running, and Termates does not queue messages. Tell the user.`,
        );
      }

      // list_teammates
      const { res, body } = await hubJson(`/api/projects/${args.projectId}/agents/${args.agentId}/teammates`);
      if (!res.ok) {
        const errMsg = (body.error as string | undefined) || `HTTP ${res.status}`;
        return errorResult(`Failed to list teammates: ${errMsg}`);
      }
      const teammates = (body.teammates as Array<{ name: string; role?: string; cli: string; status: string }> | undefined) || [];
      if (teammates.length === 0) {
        return textResult('No teammates in this project.');
      }
      const lines = teammates.map(t => {
        const role = t.role ? ` — ${t.role}` : '';
        return `- ${t.name} (${t.cli}, ${t.status})${role}`;
      });
      return textResult('Teammates:\n' + lines.join('\n'));
    } catch (err) {
      if (err instanceof ToolInputError) return errorResult(err.message);
      const msg = err instanceof Error ? err.message : String(err);
      return errorResult(`Tool call failed: ${msg}`);
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`[termates-mcp] connected as ${args.agentName} (${args.agentId})`);
}

main().catch((err) => {
  console.error('[termates-mcp] fatal:', err);
  process.exit(1);
});
