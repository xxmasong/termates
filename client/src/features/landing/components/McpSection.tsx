import { COPY, MCP_HOPS, MCP_SAMPLE_CALL, MCP_SAMPLE_RESULT } from '../constants';
import { Section } from './Section';

interface McpSectionProps {
  children?: never;
}

export const McpSection: React.FC<McpSectionProps> = () => (
  <Section id="mcp" eyebrow={COPY.mcp.eyebrow} title={COPY.mcp.title}>
    <div className="landing-mcp">
      <div className="landing-mcp__copy">
        <p>{COPY.mcp.body}</p>
        <ol className="landing-mcp__hops">
          {MCP_HOPS.map((hop, index) => (
            <li key={hop.title}>
              <span className="landing-mcp__wire">
                {String(index + 1).padStart(2, '0')} · {hop.wire}
              </span>
              <h3>{hop.title}</h3>
              <p>{hop.body}</p>
            </li>
          ))}
        </ol>
        <p className="landing-mcp__links">
          <a href="/demo">{COPY.mcp.demo} →</a>
          <a href={COPY.mcp.docsHref} rel="noreferrer" target="_blank">
            {COPY.mcp.docs} ↗
          </a>
        </p>
      </div>
      <figure className="landing-mcp__frame">
        <figcaption>{COPY.mcp.wireLabel}</figcaption>
        <pre>{MCP_SAMPLE_CALL}</pre>
        <p className="landing-mcp__result">{MCP_SAMPLE_RESULT}</p>
      </figure>
    </div>
  </Section>
);
