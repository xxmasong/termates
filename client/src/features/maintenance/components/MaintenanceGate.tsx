import { useEffect, useRef } from 'react';

import { MAINTENANCE_WINDOW_MS } from '../constants';
import { useMaintenanceStatus } from '../hooks';
import { lockPage } from '../lock';
import { minutesLeft, progress } from '../status';
import '../styles.css';

interface MaintenanceGateProps {
  onReset?: () => void;
}

const manilaTime = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Manila',
});

export const MaintenanceGate: React.FC<MaintenanceGateProps> = ({ onReset }) => {
  const { active, now, until } = useMaintenanceStatus();
  const wasActive = useRef(false);

  useEffect(() => {
    if (active) {
      wasActive.current = true;
      return lockPage();
    }

    if (wasActive.current) {
      wasActive.current = false;
      onReset?.();
    }
  }, [active, onReset]);

  const startedAt = until === null ? null : until - MAINTENANCE_WINDOW_MS;

  return (
    <div aria-live="polite" data-maintenance-toast role="status">
      {active && until !== null && startedAt !== null ? (
        <div className="maintenance-toast">
          <svg
            aria-hidden
            className="maintenance-toast__spinner"
            fill="none"
            height="22"
            viewBox="0 0 24 24"
            width="22"
          >
            <path d="M21 12a9 9 0 1 1-6.2-8.6" />
          </svg>
          <div className="maintenance-toast__content">
            <div className="maintenance-toast__title">Maintenance in progress</div>
            <div className="maintenance-toast__body">
              Demo data is being reset. Back in about 5 minutes.
            </div>
            <div className="maintenance-toast__progress" aria-hidden>
              <span style={{ width: `${progress(until, now) * 100}%` }} />
            </div>
            <div aria-hidden className="maintenance-toast__footer">
              Started {manilaTime.format(startedAt)} · about {minutesLeft(until, now)} min left
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
