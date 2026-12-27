import { useCallback, useEffect, useState } from 'react';

import {
  MAINTENANCE_COUNTDOWN_TICK_MS,
  MAINTENANCE_POLL_MS,
  MAINTENANCE_STATUS_PATH,
} from '../constants';
import { parseStatus } from '../status';
import type { MaintenanceStatus, MaintenanceStatusState } from '../types';

const INACTIVE_STATUS: MaintenanceStatus = { active: false, until: null };

export const useMaintenanceStatus = (): MaintenanceStatusState => {
  const [status, setStatus] = useState<MaintenanceStatus>(INACTIVE_STATUS);
  const [now, setNow] = useState(Date.now);

  const refresh = useCallback(async () => {
    try {
      const response = await window.fetch(MAINTENANCE_STATUS_PATH, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`Maintenance status request failed with ${response.status}`);
      }

      const checkedAt = Date.now();
      const value: unknown = await response.json();
      setStatus(parseStatus(value, checkedAt));
      setNow(checkedAt);
    } catch {
      // A transient or malformed response must not replace the last known state.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const pollId = window.setInterval(() => void refresh(), MAINTENANCE_POLL_MS);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refresh]);

  useEffect(() => {
    if (!status.active || status.until === null) {
      return;
    }

    const expire = () => {
      const checkedAt = Date.now();
      setNow(checkedAt);
      setStatus((current) =>
        current.until !== null && checkedAt >= current.until ? INACTIVE_STATUS : current,
      );
    };
    const tickId = window.setInterval(expire, MAINTENANCE_COUNTDOWN_TICK_MS);
    const expiryId = window.setTimeout(
      () => {
        expire();
        void refresh();
      },
      Math.max(0, status.until - Date.now()) + 1,
    );

    return () => {
      window.clearInterval(tickId);
      window.clearTimeout(expiryId);
    };
  }, [refresh, status.active, status.until]);

  return { ...status, now };
};
