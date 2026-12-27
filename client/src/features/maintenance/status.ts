import { MAINTENANCE_MAX_DURATION_MS, MAINTENANCE_WINDOW_MS } from './constants';
import type { MaintenanceStatus } from './types';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;

export const parseStatus = (value: unknown, now: number): MaintenanceStatus => {
  if (typeof value !== 'object' || value === null) {
    return { active: false, until: null };
  }

  const candidate = value as { maintenance?: unknown; until?: unknown };
  if (
    candidate.maintenance !== true ||
    typeof candidate.until !== 'string' ||
    !ISO_DATE_PATTERN.test(candidate.until)
  ) {
    return { active: false, until: null };
  }

  const until = Date.parse(candidate.until);
  if (!Number.isFinite(until) || until <= now || until - now > MAINTENANCE_MAX_DURATION_MS) {
    return { active: false, until: null };
  }

  return { active: true, until };
};

export const minutesLeft = (until: number, now: number): number =>
  Math.max(1, Math.ceil((until - now) / 60_000));

export const progress = (until: number, now: number): number => {
  const start = until - MAINTENANCE_WINDOW_MS;
  return Math.min(1, Math.max(0, (now - start) / MAINTENANCE_WINDOW_MS));
};
