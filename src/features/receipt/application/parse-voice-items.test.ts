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
      warnings: [],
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
      warnings: [],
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

  it('keeps an item without a budget and reports an unrecognized budget', () => {
    const result = parseSpokenItems('Roti dua ribu dari budget Tidak Ada', budgets);
    expect(result.items).toEqual([{ label: 'Roti', amount: '2000', budgetId: null, budgetWarning: 'Budget “Tidak Ada” tidak ditemukan. Item ini akan dicatat tanpa budget.' }]);
    expect(result.errors).toEqual([]);
    expect(result.warnings[0]).toContain('Budget “Tidak Ada” tidak ditemukan');
  });

  it('keeps items with missing amounts at zero without dropping valid neighboring products', () => {
    expect(parseSpokenItems('Produk A dari Makan, Produk B 10000 dari Primer', budgets)).toMatchObject({
      items: [
        { label: 'Produk A', amount: '0', budgetId: 'food' },
        { label: 'Produk B', amount: '10000', budgetId: 'primary' },
      ],
      errors: [],
      warnings: ['Nominal item “Produk A” tidak terbaca; diisi Rp0. Perbaiki nominal sebelum menyimpan.'],
    });
  });

  it('can parse products without any configured budgets', () => {
    expect(parseSpokenItems('Produk A 5000 dari Makan, Produk B 10000', [])).toMatchObject({
      items: [
        { label: 'Produk A', amount: '5000', budgetId: null },
        { label: 'Produk B', amount: '10000', budgetId: null },
      ],
      errors: [],
      warnings: [
        'Budget “Makan” tidak ditemukan. Item ini akan dicatat tanpa budget.',
        'Budget untuk item “Produk B” tidak disebut; item akan dicatat tanpa budget.',
      ],
    });
  });

  it('keeps known and unknown budget products from one recording', () => {
    expect(parseSpokenItems(
      'Produk A 5000 dari Makan, Produk B 10000 dari Primer, Produk C 5000 dari Budget Tidak Ada',
      budgets,
    )).toMatchObject({
      items: [
        { label: 'Produk A', amount: '5000', budgetId: 'food' },
        { label: 'Produk B', amount: '10000', budgetId: 'primary' },
        { label: 'Produk C', amount: '5000', budgetId: null },
      ],
      errors: [],
      warnings: ['Budget “Tidak Ada” tidak ditemukan. Item ini akan dicatat tanpa budget.'],
    });
  });

  it('does not attach a following product name to an item with an unknown budget', () => {
    expect(parseSpokenItems(
      'Produk satu 5000 dari Makan Produk dua 10000 dari budget salah Produk tiga 5000 dari Makan',
      budgets,
    )).toMatchObject({
      items: [
        { label: 'Produk satu', amount: '5000', budgetId: 'food' },
        { label: 'Produk dua', amount: '10000', budgetId: null },
        { label: 'Produk tiga', amount: '5000', budgetId: 'food' },
      ],
      errors: [],
      warnings: ['Budget “salah” tidak ditemukan. Item ini akan dicatat tanpa budget.'],
    });
  });

  it('parses chat lines in product, amount and budget hyphen format', () => {
    expect(parseSpokenItems('Produk A - 5000 - Makan\nProduk B - 10000 - Primer\nProduk C - 5000 - Budget Salah', budgets)).toMatchObject({
      items: [
        { label: 'Produk A', amount: '5000', budgetId: 'food' },
        { label: 'Produk B', amount: '10000', budgetId: 'primary' },
        { label: 'Produk C', amount: '5000', budgetId: null },
      ],
      errors: [],
      warnings: ['Budget “Budget Salah” tidak ditemukan. Item ini akan dicatat tanpa budget.'],
    });
  });
});
