import { describe, expect, it } from 'vitest';

import { minutesLeft, parseStatus, progress } from './status';

const NOW = Date.parse('2026-12-27T00:00:00.000Z');

describe('parseStatus', () => {
  it('accepts a current maintenance window', () => {
    const until = '2026-12-27T00:05:00.000Z';

    expect(parseStatus({ maintenance: true, until }, NOW)).toEqual({
      active: true,
      until: Date.parse(until),
    });
  });

  it('rejects stale maintenance windows', () => {
    expect(parseStatus({ maintenance: true, until: '2026-12-26T23:59:59.000Z' }, NOW)).toEqual({
      active: false,
      until: null,
    });
  });

  it('rejects maintenance windows more than 15 minutes away', () => {
    expect(parseStatus({ maintenance: true, until: '2026-12-27T00:15:00.001Z' }, NOW)).toEqual({
      active: false,
      until: null,
    });
  });

  it.each([
    null,
    { maintenance: false, until: '2026-12-27T00:05:00.000Z' },
    { maintenance: true, until: null },
    { maintenance: true, until: 'not-a-date' },
    { maintenance: true, until: 'December 27, 2026' },
  ])('rejects malformed status %#', (value) => {
    expect(parseStatus(value, NOW)).toEqual({ active: false, until: null });
  });
});

describe('minutesLeft', () => {
  it('rounds partial minutes up and never returns less than one', () => {
    expect(minutesLeft(NOW + 60_001, NOW)).toBe(2);
    expect(minutesLeft(NOW, NOW)).toBe(1);
    expect(minutesLeft(NOW - 60_000, NOW)).toBe(1);
  });
});

describe('progress', () => {
  const until = NOW + 5 * 60_000;

  it('tracks and clamps a five-minute maintenance window', () => {
    expect(progress(until, NOW - 1)).toBe(0);
    expect(progress(until, NOW + 2.5 * 60_000)).toBe(0.5);
    expect(progress(until, until + 1)).toBe(1);
  });
});
