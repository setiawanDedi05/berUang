export interface ParsedReceiptItem {
  label: string;
  quantity: string;
  amount: string;
}

export interface ParsedReceipt {
  merchant: string;
  date: string;
  total: string;
  items: ParsedReceiptItem[];
  rawText: string;
}

function parseAmount(raw: string): string {
  return raw.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '') || '0';
}

function parseDate(line: string): string | null {
  const iso = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) return `${iso[1]!}-${iso[2]!.padStart(2, '0')}-${iso[3]!.padStart(2, '0')}`;
  const local = line.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (!local) return null;
  return `${local[3]!}-${local[2]!.padStart(2, '0')}-${local[1]!.padStart(2, '0')}`;
}

const summaryLine = /\b(sub\s*total|subtotal|total|pajak|tax|diskon|discount|tunai|cash|kembali|change|debit|kredit|cashier|kasir|tanggal|date|invoice|receipt|struk)\b/i;

export function parseReceiptText(rawText: string): ParsedReceipt {
  const lines = rawText.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const totalLine = lines.find((line) => /\b(grand\s*total|total\s*bayar|total)\b/i.test(line) && !/sub\s*total/i.test(line));
  const totalMatch = totalLine?.match(/(?:rp\s*)?([0-9][0-9.,]*)\s*$/i)?.[1];
  const date = lines.map(parseDate).find(Boolean) ?? '';
  const merchant = lines.find((line) => !summaryLine.test(line) && !parseDate(line) && !/^[\d\s.,:/-]+$/.test(line)) ?? '';
  const items: ParsedReceiptItem[] = [];

  for (const line of lines) {
    if (summaryLine.test(line) || parseDate(line)) continue;
    const amountMatch = line.match(/(?:rp\s*)?([0-9][0-9.,]*)\s*$/i);
    if (!amountMatch) continue;
    const label = line.slice(0, amountMatch.index).replace(/[|:*-]+\s*$/, '').trim();
    if (!label || /^[\d\s.,/x]+$/i.test(label)) continue;
    const quantityMatch = label.match(/^(\d+(?:[.,]\d{1,3})?)\s*(?:x|×)\s*(.+)$/i);
    items.push({
      label: (quantityMatch?.[2] ?? label).trim(),
      quantity: quantityMatch ? quantityMatch[1]!.replace(',', '.') : '1',
      amount: parseAmount(amountMatch[1]!),
    });
  }

  return { merchant, date, total: totalMatch ? parseAmount(totalMatch) : '', items, rawText };
}
