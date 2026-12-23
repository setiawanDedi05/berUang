import { describe, expect, it } from 'vitest';
import { parseSpokenItems } from './parse-voice-items';

const budgets = [
  { id: 'food', name: 'Makan' },
  { id: 'kitchen', name: 'Dapur' },
  { id: 'primary', name: 'Primer' },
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

  it('parses three products in one recording without requiring the word budget or spoken punctuation', () => {
    expect(parseSpokenItems(
      'produk a 5000 dari makan produk b 10000 dari primer produk c 5000 dari makan',
      budgets,
    )).toEqual({
      items: [
        { label: 'produk a', amount: '5000', budgetId: 'food' },
        { label: 'produk b', amount: '10000', budgetId: 'primary' },
        { label: 'produk c', amount: '5000', budgetId: 'food' },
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
