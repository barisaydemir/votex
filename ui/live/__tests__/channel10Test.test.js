import { describe, expect, it } from 'vitest';
import {
  CHANNEL_10_INDEX,
  channel10SummaryText,
  channel10Value,
  summarizeChannel10,
} from '../channel10Test.js';

describe('channel10Value', () => {
  it('reads column 10 (index 9) and rejects non-numbers', () => {
    const row = [0, 1, 2, 3, 4, 5, 6, 7, 8, 42, 9, 10];
    expect(CHANNEL_10_INDEX).toBe(9);
    expect(channel10Value(row)).toBe(42);
    expect(channel10Value([1, 2])).toBeNull();
    expect(channel10Value(null)).toBeNull();
    expect(channel10Value([0, 0, 0, 0, 0, 0, 0, 0, 0, NaN])).toBeNull();
  });
});

describe('summarizeChannel10', () => {
  it('measures change from the baseline mean, separately up and down', () => {
    const s = summarizeChannel10([100, 100, 100], [100, 140, 60, 100]);
    expect(s.ok).toBe(true);
    expect(s.baseline).toBe(100);
    expect(s.min).toBe(60);
    expect(s.max).toBe(140);
    expect(s.maxUp).toBe(40);
    expect(s.maxDown).toBe(40);
    expect(s.count).toBe(4);
  });

  it('refuses to summarize without baseline or magnet samples', () => {
    expect(summarizeChannel10([], [1]).ok).toBe(false);
    expect(summarizeChannel10([1], []).ok).toBe(false);
  });
});

describe('channel10SummaryText', () => {
  it('prints raw counts without any physical unit', () => {
    const text = channel10SummaryText(summarizeChannel10([10], [15, 4]));
    expect(text).toContain('ham');
    expect(text).not.toMatch(/gauss|µT|uT|tesla/i);
  });
});
