import { AGENT_MODEL_OPTIONS } from '@/features/agents';
import type { ChiefMateEngine } from '@/types';

import { CHIEF_MATE_ENGINE_COPY } from '../constants';
import { useBrainActions, useBrainState } from '../hooks';

export interface ChiefMateEngineBarProps {
  children?: never;
}

/** Which CLI (and model) runs the Chief Mate's next turn. */
export const ChiefMateEngineBar: React.FC<ChiefMateEngineBarProps> = () => {
  const { brainState } = useBrainState();
  const { setSettings } = useBrainActions();
  const { engine, engines, model, status } = brainState;
  const busy = status === 'thinking';
  const models = AGENT_MODEL_OPTIONS[engine].filter((option) => option !== 'default');
  const title = busy ? CHIEF_MATE_ENGINE_COPY.busy : undefined;

  if (engines.length === 0) {
    return null;
  }

  return (
    <div className="chief-mate-engine-bar">
      <select
        aria-label={CHIEF_MATE_ENGINE_COPY.engineLabel}
        className="agent-model-bar__select"
        disabled={busy}
        onChange={(event) => setSettings(event.target.value as ChiefMateEngine)}
        title={title ?? CHIEF_MATE_ENGINE_COPY.engineLabel}
        value={engine}
      >
        {engines.map((option) => (
          <option disabled={!option.available} key={option.id} value={option.id}>
            {option.available ? option.label : CHIEF_MATE_ENGINE_COPY.notInstalled(option.label)}
          </option>
        ))}
      </select>
      <select
        aria-label={CHIEF_MATE_ENGINE_COPY.modelLabel}
        className="agent-model-bar__select"
        disabled={busy}
        onChange={(event) => setSettings(engine, event.target.value)}
        title={title ?? CHIEF_MATE_ENGINE_COPY.modelLabel}
        value={model}
      >
        <option value="">{CHIEF_MATE_ENGINE_COPY.defaultModel}</option>
        {models.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
        {model && !models.includes(model) ? <option value={model}>{model}</option> : null}
      </select>
    </div>
  );
};
