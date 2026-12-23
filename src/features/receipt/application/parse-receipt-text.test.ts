import { describe, expect, it } from 'vitest';
import { parseReceiptText } from './parse-receipt-text';

describe('parseReceiptText', () => {
  it('extracts merchant, date, item lines and the final total from common receipt text', () => {
    const result = parseReceiptText('TOKO MAJU\n23/12/2026\nSUSU UHT 18.000\n2 x ROTI 14.000\nTOTAL 32.000');

    expect(result.merchant).toBe('TOKO MAJU');
    expect(result.date).toBe('2026-12-23');
    expect(result.total).toBe('32000');
    expect(result.items).toEqual([
      { label: 'SUSU UHT', quantity: '1', amount: '18000' },
      { label: 'ROTI', quantity: '2', amount: '14000' },
    ]);
  });

  it('retains raw text and leaves uncertain fields blank for user review', () => {
    const result = parseReceiptText('GERAI UJI\nITEM TIDAK TERBACA');

    expect(result.merchant).toBe('GERAI UJI');
    expect(result.total).toBe('');
    expect(result.items).toEqual([]);
    expect(result.rawText).toBe('GERAI UJI\nITEM TIDAK TERBACA');
  });
});
