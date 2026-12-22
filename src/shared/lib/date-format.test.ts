import { describe, expect, it } from 'vitest';
import { formatDisplayDate, formatDisplayDateRange } from './date-format';

describe('period date display', () => {
  it('formats ISO dates in the Indonesian long date format', () => {
    expect(formatDisplayDateRange('2026-12-01', '2026-12-31')).toBe('1 Desember 2026 – 31 Desember 2026');
  });

  it('keeps invalid dates unchanged instead of displaying a shifted date', () => {
    expect(formatDisplayDate('2026-02-30')).toBe('2026-02-30');
  });
});
