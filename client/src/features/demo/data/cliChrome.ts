import type { Agent } from '@/types';

import { ansi, CRLF, lines } from '../backend/ansi';

type Cli = Agent['cli'];

/** The screen a CLI shows right after it starts. Plain rows, so it reads at any width. */
export const bootScreen = (agent: Pick<Agent, 'cli' | 'cwd' | 'name'>): string => {
  if (agent.cli === 'claude') {
    return `${lines(
      ansi.yellow(`${ansi.bold('✻ Claude Code')}`),
      ansi.dim(`  cwd: ${agent.cwd}`),
      ansi.dim('  /help for commands · termates MCP: connected'),
    )}${CRLF}`;
  }

  if (agent.cli === 'codex') {
    return `${lines(
      ansi.bold('>_ Codex'),
      ansi.dim(`  directory: ${agent.cwd}`),
      ansi.dim('  approvals: on-request · mcp: termates ✓'),
    )}${CRLF}`;
  }

  return `${lines(
    ansi.blue(ansi.bold('◆ Gemini CLI')),
    ansi.dim(`  ${agent.cwd}`),
    ansi.dim('  MCP servers: termates (4 tools) · /help for commands'),
  )}${CRLF}`;
};

const promptMark = (cli: Cli): string => (cli === 'codex' ? ansi.cyan('›') : ansi.bold('>'));

/** A prompt line, as the user (or Termates) entered it. */
export const promptLine = (cli: Cli, text: string): string =>
  lines(`${promptMark(cli)} ${text}`, '');

/** Just the prompt marker, for a prompt that is typed out afterwards. */
export const promptStart = (cli: Cli): string => `${promptMark(cli)} `;

export const say = (cli: Cli, text: string): string => {
  if (cli === 'claude') return lines(`${ansi.bold('●')} ${text}`, '');
  if (cli === 'codex') return lines(`${ansi.bold('•')} ${text}`, '');
  return lines(`${ansi.magenta('✦')} ${text}`, '');
};

/** A tool call and its indented result rows. */
export const tool = (cli: Cli, call: string, ...results: string[]): string => {
  if (cli === 'claude') {
    return lines(
      `${ansi.green('●')} ${ansi.bold(call)}`,
      ...results.map((row, index) => `  ${index === 0 ? '⎿ ' : '  '} ${row}`),
      '',
    );
  }

  if (cli === 'codex') {
    return lines(
      `${ansi.bold('•')} ${call}`,
      ...results.map((row, index) => `  ${index === 0 ? '└' : ' '} ${row}`),
      '',
    );
  }

  return lines(
    `${ansi.green('✔')} ${ansi.bold(call)}`,
    ...results.map((row) => `    ${ansi.dim(row)}`),
    '',
  );
};

const clip = (text: string, size: number): string =>
  text.length > size ? `${text.slice(0, size - 1)}…` : text;

/** The sending side of an agent-to-agent message. */
export const messageCall = (cli: Cli, target: string, text: string, delivered: boolean): string => {
  const result = delivered
    ? ansi.dim(`Delivered to ${target}`)
    : ansi.yellow(`${target} is not running, message not delivered`);
  const args = `target: "${target}", message: "${clip(text, 72)}"`;

  if (cli === 'claude') return tool(cli, `termates - message_agent (MCP)(${args})`, result);
  if (cli === 'codex') return tool(cli, `Called termates.message_agent({${args}})`, result);
  return tool(cli, `message_agent (termates MCP) ${args}`, result);
};

/** What Termates types into a running CLI when a teammate messages it. */
export const incomingMessage = (cli: Cli, fromName: string, text: string): string =>
  lines(
    `${promptMark(cli)} ${ansi.cyan(`[Message from ${fromName}]:`)} ${text} ${ansi.dim(
      `— Reply to ${fromName} by calling message_agent(target="${fromName}", message="<your reply>").`,
    )}`,
    '',
  );

export const exitScreen = (cli: Cli): string =>
  lines('', ansi.dim(`[${cli} exited · stopped from Termates]`), '');

export const readOnlyNotice = (signupUrl: string): string =>
  lines(
    '',
    `${ansi.yellow('⚑')} This demo terminal is read-only, so keystrokes are not sent anywhere.`,
    `  ${ansi.dim('To drive real CLIs in your own workspace:')} ${ansi.cyan(signupUrl)}`,
    '',
  );
