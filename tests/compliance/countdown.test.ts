import { describe, expect, it } from 'vitest';
import { formatDuration } from '../../src/util/time';

describe('countdown formatting', () => {
  it('formats durations in natural language', () => {
    expect(formatDuration(0)).toBe('0 seconds');
    expect(formatDuration(5)).toBe('5 seconds');
    expect(formatDuration(60)).toBe('1 minute');
    expect(formatDuration(300)).toBe('5 minutes');
    expect(formatDuration(3661)).toBe('1 hour 1 minute 1 second');
  });

  it('clamps negative and fractional values', () => {
    expect(formatDuration(-4)).toBe('0 seconds');
    expect(formatDuration(2.9)).toBe('2 seconds');
  });
});
