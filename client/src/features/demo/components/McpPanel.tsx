import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

import type { Agent } from '@/types';

import { Badge, Button, FormField, Icon } from '@/components';

import type { DemoBackend } from '../backend';
import { canCallMcp } from '../backend/mcpTrace';
import type { DemoMcpTrace } from '../types';
import '../styles.css';

const SAMPLE_MESSAGE = 'Is POST /api/orders ready? I am wiring the checkout form to it now.';

const json = (value: unknown): string => JSON.stringify(value, null, 2);

const timeOf = (iso: string): string =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const traceLabel = (trace: DemoMcpTrace): string =>
  `${timeOf(trace.ts)} · ${trace.from.name} · ${trace.tool}${trace.to ? ` → ${trace.to}` : ''}`;

interface McpPanelProps {
  backend: DemoBackend;
  projectId: string;
  agents: Agent[];
  children?: never;
}

/**
 * Demo-only view of the termates MCP server at work: pick two cligents, send
 * a message_agent call, and read the frames on both hops (stdio JSON-RPC and
 * the HTTP call to the Termates web server).
 */
export const McpPanel: React.FC<McpPanelProps> = ({ agents, backend, projectId }) => {
  const subscribe = useCallback((listener: () => void) => backend.onMcpTrace(listener), [backend]);
  const allTraces = useSyncExternalStore(
    subscribe,
    useCallback(() => backend.mcpSnapshot(), [backend]),
  );
  const log = useMemo(
    () => allTraces.filter((trace) => trace.projectId === projectId),
    [allTraces, projectId],
  );

  const senders = useMemo(() => agents.filter(canCallMcp), [agents]);
  const [fromId, setFromId] = useState('');
  const from = senders.find((agent) => agent.id === fromId) ?? senders[0];
  const recipients = useMemo(
    () => agents.filter((agent) => agent.id !== from?.id),
    [agents, from?.id],
  );
  const [toId, setToId] = useState('');
  const to = recipients.find((agent) => agent.id === toId) ?? recipients[0];
  const [selectedId, setSelectedId] = useState('');
  const selected = log.find((trace) => trace.id === selectedId) ?? log[0];

  const send = useCallback(() => {
    if (!from || !to) return;
    if (backend.runMcpExchange(from, to, SAMPLE_MESSAGE)) setSelectedId('');
  }, [backend, from, to]);

  const fromStopped = from?.status === 'stopped';

  return (
    <section className="feature-panel mcp-panel" aria-labelledby="mcp-panel-title">
      <header className="feature-panel__header">
        <div>
          <h2 id="mcp-panel-title">MCP</h2>
          <p>How cligents message each other through the termates MCP server</p>
        </div>
        <Badge tone="idle" withDot>
          Simulated
        </Badge>
      </header>

      <div className="mcp-panel__body">
        <form
          className="mcp-panel__controls"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <FormField label="From">
            <select
              className="input"
              onChange={(event) => setFromId(event.target.value)}
              value={from?.id ?? ''}
            >
              {senders.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name} ({agent.cli})
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="To">
            <select
              className="input"
              onChange={(event) => setToId(event.target.value)}
              value={to?.id ?? ''}
            >
              {recipients.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                  {agent.status === 'stopped' ? ' (stopped)' : ''}
                </option>
              ))}
            </select>
          </FormField>
          <Button disabled={!from || !to || fromStopped} icon="send" type="submit" variant="primary">
            Send over MCP
          </Button>
        </form>
        <p className="mcp-panel__hint">
          {fromStopped
            ? `${from?.name} is stopped, so it cannot call tools. Start it from Terminals first.`
            : `Sends “${SAMPLE_MESSAGE}” the way ${from?.name ?? 'a cligent'} would. Gemini cligents receive messages but do not have the MCP server yet.`}
        </p>

        {selected ? (
          <>
            <FormField label="Tool call">
              <select
                className="input"
                onChange={(event) => setSelectedId(event.target.value)}
                value={selected.id}
              >
                {log.map((trace) => (
                  <option key={trace.id} value={trace.id}>
                    {traceLabel(trace)}
                  </option>
                ))}
              </select>
            </FormField>

            <ol className="mcp-panel__hops" aria-label="Path of this call" key={selected.id}>
              <li className="mcp-hop">
                <header className="mcp-hop__head">
                  <span className="mcp-hop__step">1</span>
                  <span className="mcp-hop__title">
                    {selected.from.name} → termates MCP server
                  </span>
                  <span className="mcp-hop__wire">stdio · JSON-RPC request</span>
                </header>
                <pre className="mcp-hop__code">{json(selected.request)}</pre>
              </li>
              <li className="mcp-hop">
                <header className="mcp-hop__head">
                  <span className="mcp-hop__step">2</span>
                  <span className="mcp-hop__title">MCP server → Termates web server</span>
                  <span className="mcp-hop__wire">
                    HTTP {selected.hub.method} · {selected.hub.status}
                  </span>
                </header>
                <pre className="mcp-hop__code">
                  {`${selected.hub.method} ${selected.hub.path}\n`}
                  {selected.hub.body ? `${json(selected.hub.body)}\n\n` : '\n'}
                  {`← ${selected.hub.status}\n${json(selected.hub.response)}`}
                </pre>
              </li>
              <li className="mcp-hop">
                <header className="mcp-hop__head">
                  <span className="mcp-hop__step">3</span>
                  <span className="mcp-hop__title">
                    {selected.tool === 'message_agent'
                      ? `Typed into ${selected.to}'s terminal, result back to ${selected.from.name}`
                      : `Result back to ${selected.from.name}`}
                  </span>
                  <span className="mcp-hop__wire">stdio · JSON-RPC result</span>
                </header>
                <pre className="mcp-hop__code">{json(selected.response)}</pre>
              </li>
            </ol>
          </>
        ) : (
          <p className="mcp-panel__empty">
            <Icon name="bolt" size={14} /> No MCP calls yet. Send one above.
          </p>
        )}
      </div>
    </section>
  );
};
