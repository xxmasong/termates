import { Button, Icon } from '@/components';
import { classNames } from '@/lib/utils';

import { useChiefMateHud, type ChiefMateHudNotice } from '../hooks';

export interface ChiefMateHudProps {
  awaiting: ChiefMateHudNotice[];
  headerListening: boolean;
  idleCount: number;
  onOpenFull: () => void;
  onSelectAgent: (projectId: string, agentId: string) => void;
  runningCount: number;
}

export const ChiefMateHud: React.FC<ChiefMateHudProps> = ({
  awaiting,
  headerListening,
  idleCount,
  onOpenFull,
  onSelectAgent,
  runningCount,
}) => {
  const hud = useChiefMateHud({ headerListening });

  return (
    <div className="chief-mate-hud">
      {hud.expanded ? (
        <div className="chief-mate-hud__panel">
          <header className="chief-mate-hud__header">
            <div
              className={classNames('chief-mate-hud__mini-orb', `chief-mate-hud__mini-orb--${hud.state}`)}
            >
              <Icon name="logo" size={12} />
            </div>
            <span className="chief-mate-hud__title">The Chief Mate</span>
            <Button
              icon="message"
              iconOnly
              onClick={onOpenFull}
              size="sm"
              title="Open full conversation"
              variant="ghost"
            />
            <Button
              icon="x"
              iconOnly
              onClick={hud.close}
              size="sm"
              title="Collapse"
              variant="ghost"
            />
          </header>

          <div className="chief-mate-hud__wake">
            <Icon name="mic" size={11} />
            <span>
              {hud.wake.supported
                ? hud.wake.enabled
                  ? 'Wake word on'
                  : 'Wake word off'
                : 'Wake word unavailable'}
            </span>
            {hud.wake.enabled ? <code>{hud.wake.phrase}</code> : null}
          </div>

          <div className="chief-mate-hud__status">
            <span>
              <i className="status-dot status-dot--running" />
              {runningCount} running
            </span>
            <span>
              <i className="status-dot status-dot--awaiting_input" />
              {awaiting.length} awaiting
            </span>
            <span>
              <i className="status-dot status-dot--idle" />
              {idleCount} idle
            </span>
          </div>

          {awaiting.length > 0 ? (
            <div className="chief-mate-hud__awaiting">
              {awaiting.slice(0, 6).map((notice) => (
                <button
                  className="chief-mate-hud__awaiting-row"
                  key={notice.agentId}
                  onClick={() => onSelectAgent(notice.projectId, notice.agentId)}
                  type="button"
                >
                  <span className="status-dot status-dot--awaiting_input" />
                  <span className="chief-mate-hud__awaiting-name">{notice.agentName}</span>
                  <span className="chief-mate-hud__awaiting-project">{notice.projectName}</span>
                </button>
              ))}
            </div>
          ) : null}

          {hud.status === 'thinking' || hud.replyHtml ? (
            <div className="chief-mate-hud__reply">
              {hud.status === 'thinking' ? (
                <span className="chief-mate-hud__working">
                  <span className="chief-mate-hud__dot" />
                  <span className="chief-mate-hud__dot" />
                  <span className="chief-mate-hud__dot" />
                  The Chief Mate is working...
                  <Button icon="stop" onClick={hud.abort} size="sm" variant="danger">
                    Stop
                  </Button>
                </span>
              ) : (
                <>
                  <Button
                    aria-label="Clear Chief Mate reply"
                    className="chief-mate-hud__clear"
                    icon="x"
                    iconOnly
                    onClick={hud.clearReply}
                    size="sm"
                    variant="ghost"
                  />
                  <div
                    className="chief-mate-hud__reply-text brain-markdown"
                    dangerouslySetInnerHTML={{ __html: hud.replyHtml }}
                  />
                </>
              )}
            </div>
          ) : null}

          <footer className="chief-mate-hud__compose">
            {hud.speech.supported ? (
              <Button
                className={classNames(hud.speech.listening && 'chief-mate-hud__mic--on')}
                icon="mic"
                iconOnly
                onClick={hud.speech.toggle}
                size="md"
                title={hud.speech.error ?? (hud.speech.listening ? 'Stop listening' : 'Voice')}
                variant="ghost"
              />
            ) : null}
            <input
              className="chief-mate-hud__input"
              onChange={(event) => hud.setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  hud.submit();
                }
              }}
              placeholder="Speak or type to the Chief Mate..."
              value={hud.input}
            />
            <Button
              disabled={!hud.input.trim()}
              icon="send"
              iconOnly
              onClick={hud.submit}
              size="md"
              variant="primary"
            />
          </footer>
        </div>
      ) : null}

      <button
        aria-label="Open Chief Mate HUD"
        className={classNames('chief-mate-hud__orb', `chief-mate-hud__orb--${hud.state}`)}
        onClick={hud.toggleExpanded}
        title="The Chief Mate"
        type="button"
      >
        <span className="chief-mate-hud__ring" />
        <span className="chief-mate-hud__ring chief-mate-hud__ring--second" />
        <span className="chief-mate-hud__core">
          <Icon name="logo" size={24} />
        </span>
        {awaiting.length > 0 ? <span className="chief-mate-hud__badge">{awaiting.length}</span> : null}
      </button>
    </div>
  );
};
