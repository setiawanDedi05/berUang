export interface ReceiptItemDraft {
  id: string;
  label: string;
  quantity: string;
  amount: string;
  budgetId: string;
}

export interface ReceiptDraft {
  merchant: string;
  date: string;
  total: string;
  items: ReceiptItemDraft[];
}

const maxLedgerAmount = 9223372036854775807n;

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function sumReceiptItems(items: Pick<ReceiptItemDraft, 'amount'>[]): bigint {
  return items.reduce((sum, item) => {
    if (!/^\d+$/.test(item.amount)) return sum;
    return sum + BigInt(item.amount);
  }, 0n);
}

export function validateReceiptDraft(draft: ReceiptDraft, accountId: string): string[] {
  const errors: string[] = [];
  if (!accountId) errors.push('Pilih rekening pembayaran.');
  if (!isValidDate(draft.date)) errors.push('Tanggal transaksi belum valid.');
  if (!/^\d+$/.test(draft.total) || BigInt(draft.total || '0') <= 0n || BigInt(draft.total || '0') > maxLedgerAmount) errors.push('Total struk harus berupa rupiah bulat yang valid.');
  if (draft.items.length === 0) errors.push('Tambahkan minimal satu produk.');
  draft.items.forEach((item, index) => {
    if (!item.label.trim()) errors.push(`Nama produk ${index + 1} wajib diisi.`);
    if (!/^\d+$/.test(item.amount) || BigInt(item.amount || '0') <= 0n || BigInt(item.amount || '0') > maxLedgerAmount) errors.push(`Nominal produk ${index + 1} harus berupa rupiah bulat yang valid.`);
    if (!/^\d+(\.\d{1,3})?$/.test(item.quantity) || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 || Number(item.quantity) > 999999999.999) errors.push(`Jumlah produk ${index + 1} belum valid.`);
    if (!item.budgetId) errors.push(`Pilih satu budget untuk ${item.label.trim() || `produk ${index + 1}`}.`);
  });
  if (/^\d+$/.test(draft.total) && sumReceiptItems(draft.items) !== BigInt(draft.total)) {
    errors.push('Jumlah nominal produk harus sama dengan total struk. Koreksi nilai produk sebelum menyimpan.');
  }
  return errors;
}
