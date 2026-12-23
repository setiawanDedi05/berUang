import { describe, expect, it } from 'vitest';
import { sumReceiptItems, validateReceiptDraft, type ReceiptDraft } from './receipt-rules';

const validDraft: ReceiptDraft = {
  merchant: 'Toko Uji',
  date: '2026-12-23',
  total: '30000',
  items: [
    { id: 'a', label: 'Susu', quantity: '1', amount: '10000', budgetId: 'budget-a' },
    { id: 'b', label: 'Roti', quantity: '2', amount: '20000', budgetId: 'budget-b' },
  ],
};

describe('receipt review rules', () => {
  it('requires one budget per item and exact agreement with the transaction total', () => {
    expect(validateReceiptDraft(validDraft, 'account-a')).toEqual([]);
    expect(validateReceiptDraft({ ...validDraft, items: [{ ...validDraft.items[0]!, budgetId: '' }] }, 'account-a'))
      .toContain('Pilih satu budget untuk Susu.');
    expect(validateReceiptDraft({ ...validDraft, total: '29999' }, 'account-a'))
      .toContain('Jumlah nominal produk harus sama dengan total struk. Koreksi nilai produk sebelum menyimpan.');
  });

  it('uses integer rupiah for item totals', () => {
    expect(sumReceiptItems(validDraft.items)).toBe(30000n);
  });

  it('rejects calendar-invalid dates and fractional rupiah', () => {
    expect(validateReceiptDraft({ ...validDraft, date: '2026-02-30' }, 'account-a'))
      .toContain('Tanggal transaksi belum valid.');
    expect(validateReceiptDraft({ ...validDraft, total: '30000.5' }, 'account-a'))
      .toContain('Total struk harus berupa rupiah bulat yang valid.');
  });
});
