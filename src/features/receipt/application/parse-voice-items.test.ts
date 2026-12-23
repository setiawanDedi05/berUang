import { describe, expect, it } from 'vitest';
import { parseSpokenItems } from './parse-voice-items';

const budgets = [
  { id: 'food', name: 'Makan' },
  { id: 'kitchen', name: 'Dapur' },
  { id: 'long', name: 'Makan dan Minum' },
];

describe('parseSpokenItems', () => {
  it('parses several product, amount and budget phrases from one utterance', () => {
    expect(parseSpokenItems(
      'Indomie goreng sepuluh ribu dari budget Makan, minyak goreng dua puluh ribu dari budget Dapur.',
      budgets,
    )).toEqual({
      items: [
        { label: 'Indomie goreng', amount: '10000', budgetId: 'food' },
        { label: 'minyak goreng', amount: '20000', budgetId: 'kitchen' },
      ],
      errors: [],
    });
  });

  it('recognizes compound Indonesian amount words and the longest exact budget name', () => {
    expect(parseSpokenItems(
      'Beras dua puluh lima ribu dari budget Makan dan Minum',
      budgets,
    ).items).toEqual([{ label: 'Beras', amount: '25000', budgetId: 'long' }]);
    expect(parseSpokenItems(
      'Minyak seratus dua puluh ribu dari budget Dapur',
      budgets,
    ).items).toEqual([{ label: 'Minyak', amount: '120000', budgetId: 'kitchen' }]);
  });

  it('reports missing budgets or money without dropping corrected items silently', () => {
    const result = parseSpokenItems('Roti dua ribu dari budget Tidak Ada', budgets);
    expect(result.items).toEqual([]);
    expect(result.errors[0]).toContain('tidak ditemukan');
  });
});
