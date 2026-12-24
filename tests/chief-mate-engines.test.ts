import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import { CHIEF_MATE_ENGINE_SPECS, toolLabel, type EngineContext } from '../src/daemon/chief-mate-engines.js';
import { isValidModel } from '../src/daemon/chief-mate-limits.js';

const brainDir = fs.mkdtempSync(path.join(os.tmpdir(), 'termates-chief-mate-'));
const ctx = (over: Partial<EngineContext> = {}): EngineContext => ({
  brainDir,
  persona: '# Chief Mate',
  mcpCommand: '/usr/bin/node',
  mcpArgs: ['/x/chief-mate-mcp-server.js', '--daemon', 'http://127.0.0.1:3210'],
  model: '',
  sessionId: null,
  prompt: 'hello',
  ...over,
});

after(() => fs.rmSync(brainDir, { recursive: true, force: true }));

describe('toolLabel', () => {
  it('names MCP tools server/tool for every engine', () => {
    assert.equal(toolLabel('mcp__termates_chief_mate__ask_agent'), 'chief-mate/ask_agent');
    assert.equal(toolLabel('mcp_termates_chief_mate_list_projects'), 'chief-mate/list_projects');
    assert.equal(toolLabel('Read'), 'Read');
  });
});

describe('isValidModel', () => {
  it('accepts plain model ids and rejects anything flag- or shell-like', () => {
    for (const ok of ['', 'opus', 'opus[1m]', 'gpt-5.6-terra', 'models/gemini-3.8-flash']) {
      assert.ok(isValidModel(ok), ok);
    }
    for (const bad of ['--dangerously-skip-permissions', 'a b', 'x;rm -rf /', '$(id)', 'a'.repeat(101)]) {
      assert.ok(!isValidModel(bad), bad);
    }
  });
});

describe('codex engine', () => {
  it('runs read-only with only the Chief Mate tools pre-approved, never bypassing', () => {
    const turn = CHIEF_MATE_ENGINE_SPECS.codex.prepare(ctx({ model: 'gpt-5.6' }));
    assert.ok(!turn.args.some((arg) => arg.includes('dangerously')));
    assert.deepEqual(turn.args.slice(0, 3), ['exec', '--cd', brainDir]);
    const config = fs.readFileSync(path.join(brainDir, 'codex-home', 'config.toml'), 'utf-8');
    assert.match(config, /sandbox_mode = "read-only"/);
    assert.match(config, /approval_policy = "never"/);
    assert.match(config, /\[features\][\s\S]*shell_tool = false[\s\S]*unified_exec = false/);
    assert.match(config, /\[mcp_servers\.termates_chief_mate\][\s\S]*default_tools_approval_mode = "approve"/);
    assert.match(config, /model = "gpt-5.6"/);
    assert.equal(turn.stdin, 'hello');
  });

  it('drops the pre-rename keeper server from an existing config', () => {
    const home = path.join(brainDir, 'codex-home');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.toml'), '[mcp_servers.keeper]\ncommand = "node"\n');
    CHIEF_MATE_ENGINE_SPECS.codex.prepare(ctx());
    const config = fs.readFileSync(path.join(home, 'config.toml'), 'utf-8');
    assert.doesNotMatch(config, /mcp_servers\.keeper\b/);
    assert.match(config, /\[mcp_servers\.termates_chief_mate\]/);
  });

  it('resumes the stored thread', () => {
    const turn = CHIEF_MATE_ENGINE_SPECS.codex.prepare(ctx({ sessionId: 'thread-1' }));
    assert.deepEqual(turn.args.slice(0, 3), ['exec', 'resume', 'thread-1']);
  });

  it('parses thread ids, answers and tool calls', () => {
    const parser = CHIEF_MATE_ENGINE_SPECS.codex.parser();
    assert.equal(parser.line('{"type":"thread.started","thread_id":"t9"}').sessionId, 't9');
    assert.deepEqual(
      parser.line('{"type":"item.completed","item":{"type":"agent_message","text":" hi "}}').messages,
      [{ role: 'assistant', text: 'hi' }],
    );
    const [tool] = parser.line(
      '{"type":"item.completed","item":{"type":"mcp_tool_call","server":"termates_chief_mate","tool":"list_projects","arguments":{}}}',
    ).messages;
    assert.equal(tool.tool, 'chief-mate/list_projects');
    assert.deepEqual(parser.line('not json').messages, []);
  });
});

describe('claude engine', () => {
  it('disables built-in tools and allows only the Chief Mate MCP server', () => {
    const turn = CHIEF_MATE_ENGINE_SPECS.claude.prepare(ctx({ model: 'haiku' }));
    const at = (flag: string) => turn.args[turn.args.indexOf(flag) + 1];
    assert.equal(at('--tools'), '');
    assert.equal(at('--allowedTools'), 'mcp__termates_chief_mate__*');
    assert.ok(turn.args.includes('--strict-mcp-config'));
    assert.equal(at('--model'), 'haiku');
    assert.equal(at('--session-id'), turn.sessionId);
    assert.ok(!turn.args.some((arg) => arg.includes('skip-permissions')));
    const mcp = JSON.parse(fs.readFileSync(at('--mcp-config'), 'utf-8'));
    assert.deepEqual(Object.keys(mcp.mcpServers), ['termates_chief_mate']);
  });

  it('resumes an existing session instead of starting one', () => {
    const turn = CHIEF_MATE_ENGINE_SPECS.claude.prepare(ctx({ sessionId: 's-1' }));
    assert.equal(turn.args[turn.args.indexOf('--resume') + 1], 's-1');
    assert.ok(!turn.args.includes('--session-id'));
  });

  it('parses text, tool use, thinking and errors', () => {
    const parser = CHIEF_MATE_ENGINE_SPECS.claude.parser();
    assert.equal(parser.line('{"type":"system","subtype":"init","session_id":"s-2"}').sessionId, 's-2');
    const { messages } = parser.line(
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [
            { type: 'thinking', thinking: 'plan' },
            { type: 'text', text: 'Checking.' },
            { type: 'tool_use', name: 'mcp__termates_chief_mate__list_projects', input: {} },
          ],
        },
      }),
    );
    assert.deepEqual(
      messages.map((m) => [m.role, m.tool ?? m.text]),
      [
        ['reasoning', 'plan'],
        ['assistant', 'Checking.'],
        ['tool', 'chief-mate/list_projects'],
      ],
    );
    assert.deepEqual(parser.line('{"type":"result","is_error":true,"result":"Not logged in"}').messages, [
      { role: 'error', text: 'Not logged in' },
    ]);
  });
});

describe('gemini engine', () => {
  it('disables built-in tools, trusts only the Chief Mate server and passes the prompt as an argument', () => {
    const turn = CHIEF_MATE_ENGINE_SPECS.gemini.prepare(ctx());
    const at = (flag: string) => turn.args[turn.args.indexOf(flag) + 1];
    assert.equal(at('--allowed-mcp-server-names'), 'termates_chief_mate');
    assert.equal(at('-p'), 'hello');
    assert.equal(at('--session-id'), turn.sessionId);
    assert.ok(!turn.args.includes('yolo'));
    const settings = JSON.parse(fs.readFileSync(path.join(turn.cwd, '.gemini', 'settings.json'), 'utf-8'));
    assert.equal(settings.mcpServers.termates_chief_mate.trust, true);
    assert.deepEqual(settings.tools, { core: [] });
    assert.equal(fs.readFileSync(path.join(turn.cwd, 'GEMINI.md'), 'utf-8'), '# Chief Mate');
  });

  it('joins streamed deltas into one answer, split around tool calls', () => {
    const parser = CHIEF_MATE_ENGINE_SPECS.gemini.parser();
    assert.deepEqual(parser.line('{"type":"message","role":"assistant","content":"Look","delta":true}').messages, []);
    const atTool = parser.line('{"type":"tool_use","tool_name":"mcp_termates_chief_mate_read_wiki","parameters":{"p":1}}');
    assert.deepEqual(
      atTool.messages.map((m) => m.tool ?? m.text),
      ['Look', 'chief-mate/read_wiki'],
    );
    parser.line('{"type":"message","role":"assistant","content":"Done ","delta":true}');
    parser.line('{"type":"message","role":"assistant","content":"now.","delta":true}');
    assert.deepEqual(parser.line('{"type":"result","status":"success"}').messages, [
      { role: 'assistant', text: 'Done now.' },
    ]);
    parser.line('{"type":"message","role":"assistant","content":"tail","delta":true}');
    assert.deepEqual(parser.end(), [{ role: 'assistant', text: 'tail' }]);
  });

  it('reports a failed result', () => {
    const parser = CHIEF_MATE_ENGINE_SPECS.gemini.parser();
    assert.deepEqual(parser.line('{"type":"result","status":"error","error":{"message":"quota"}}').messages, [
      { role: 'error', text: 'quota' },
    ]);
  });
});

describe('syncNewerAuth', () => {
  it('copies a Codex login only when it was refreshed more recently', async () => {
    const { syncNewerAuth } = await import('../src/daemon/chief-mate-engines.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'termates-auth-'));
    const user = path.join(dir, 'user.json');
    const chiefMate = path.join(dir, 'chiefMate.json');
    const auth = (at: string, token: string) => JSON.stringify({ last_refresh: at, tokens: { refresh_token: token } });
    fs.writeFileSync(user, auth('2026-10-01T00:00:00Z', 'old'));
    syncNewerAuth(user, chiefMate);
    assert.match(fs.readFileSync(chiefMate, 'utf-8'), /"old"/);
    assert.equal(fs.statSync(chiefMate).mode & 0o777, 0o600);

    // The Chief Mate's codex refreshed: the rotated token goes back to the user…
    fs.writeFileSync(chiefMate, auth('2026-10-02T00:00:00Z', 'rotated'));
    syncNewerAuth(chiefMate, user);
    assert.match(fs.readFileSync(user, 'utf-8'), /"rotated"/);
    // …and an older copy never overwrites a newer login.
    fs.writeFileSync(chiefMate, auth('2026-09-01T00:00:00Z', 'stale'));
    syncNewerAuth(chiefMate, user);
    assert.match(fs.readFileSync(user, 'utf-8'), /"rotated"/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
