import { describe, expect, it } from 'vitest';
import { formatDuration } from '../../src/util/time';

describe('countdown formatting', () => {
  it('formats seconds as HH:MM:SS', () => {
    expect(formatDuration(0)).toBe('00:00:00');
    expect(formatDuration(5)).toBe('00:00:05');
    expect(formatDuration(60)).toBe('00:01:00');
    expect(formatDuration(300)).toBe('00:05:00');
    expect(formatDuration(3661)).toBe('01:01:01');
  });

  it('clamps negative and fractional values', () => {
    expect(formatDuration(-4)).toBe('00:00:00');
    expect(formatDuration(2.9)).toBe('00:00:02');
  });
});
