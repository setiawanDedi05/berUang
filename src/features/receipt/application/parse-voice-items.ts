import type { Budget } from '@/features/budget';

export interface SpokenItem {
  label: string;
  amount: string;
  budgetId: string | null;
  amountWarning?: string;
  budgetWarning?: string;
}

export interface SpokenItemsResult {
  items: SpokenItem[];
  errors: string[];
  warnings: string[];
}

const numberWords: Record<string, number> = {
  se: 1,
  seratus: 100,
  seribu: 1_000,
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
  nol: 0,
};

function parseSmallNumber(words: string[]): number | null {
  if (!words.length) return 0;
  if (words.length === 1) {
    const numeric = Number(words[0]);
    if (/^\d+$/.test(words[0]!) && Number.isSafeInteger(numeric)) return numeric;
    return numberWords[words[0]!] ?? null;
  }
  const ratus = words.indexOf('ratus');
  if (ratus >= 0) {
    const prefix = parseSmallNumber(words.slice(0, ratus));
    const suffix = parseSmallNumber(words.slice(ratus + 1));
    return prefix === null || suffix === null || prefix < 1 || prefix > 9 ? null : prefix * 100 + suffix;
  }
  const puluh = words.indexOf('puluh');
  if (puluh >= 0) {
    const prefix = parseSmallNumber(words.slice(0, puluh));
    const suffix = parseSmallNumber(words.slice(puluh + 1));
    return prefix === null || suffix === null || prefix < 1 || prefix > 9 || suffix > 9 ? null : prefix * 10 + suffix;
  }
  const belas = words.indexOf('belas');
  if (belas >= 0) {
    const prefix = parseSmallNumber(words.slice(0, belas));
    return prefix === null || prefix < 1 || prefix > 9 ? null : prefix + 10;
  }
  return null;
}

function parseAmountWords(words: string[]): number | null {
  if (!words.length) return null;
  const juta = words.indexOf('juta');
  if (juta >= 0) {
    const prefix = parseSmallNumber(words.slice(0, juta));
    const rest = words.slice(juta + 1);
    const suffix = rest.length ? parseAmountWords(rest) : 0;
    return prefix === null || suffix === null ? null : prefix * 1_000_000 + suffix;
  }
  const ribu = words.indexOf('ribu');
  if (ribu >= 0) {
    const prefix = parseSmallNumber(words.slice(0, ribu));
    const rest = words.slice(ribu + 1);
    const suffix = rest.length ? parseAmountWords(rest) : 0;
    return prefix === null || suffix === null ? null : prefix * 1_000 + suffix;
  }
  return parseSmallNumber(words);
}

function parseAmountSuffix(segment: string): { label: string; amount: string } | null {
  const numeric = segment.match(/(?:rp\s*)?([0-9][0-9.,]*)\s*(?:rupiah)?\s*$/i);
  if (numeric && numeric.index !== undefined) {
    const amount = numeric[1]!.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
    const label = segment.slice(0, numeric.index).replace(/[,:-]+\s*$/, '').trim();
    if (label && amount && BigInt(amount) > 0n) return { label, amount };
  }

  const cleaned = segment.trim().replace(/\s+rupiah\s*$/i, '');
  const words = cleaned.toLowerCase().replace(/\bseratus\b/g, 'se ratus').replace(/\bseribu\b/g, 'se ribu').split(/\s+/);
  const allowed = new Set([...Object.keys(numberWords), 'ratus', 'puluh', 'belas', 'ribu', 'juta']);
  for (let start = 0; start < words.length; start += 1) {
    const suffix = words.slice(start).map((word) => word.replace(/[,.:]+$/, ''));
    if (!suffix.every((word) => allowed.has(word) || /^\d+$/.test(word))) continue;
    const amount = parseAmountWords(suffix);
    const label = cleaned.split(/\s+/).slice(0, start).join(' ').replace(/[,;:-]+\s*$/, '').trim();
    if (amount && amount > 0 && Number.isSafeInteger(amount) && label) return { label, amount: String(amount) };
  }
  return null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseSpokenItems(text: string, budgets: Pick<Budget, 'id' | 'name'>[]): SpokenItemsResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const names = [...budgets].sort((a, b) => b.name.length - a.name.length);
  const budgetPattern = names.map((budget) => escapeRegExp(budget.name)).join('|');
  const pattern = budgetPattern
    ? new RegExp(`\\bdari\\s+(?:budget\\s+)?(${budgetPattern})(?=$|[\\s,.!?;])`, 'giu')
    : null;
  const items: SpokenItem[] = [];
  const addItem = (segment: string, budget: Pick<Budget, 'id' | 'name'> | null, unknownBudget?: string) => {
    const cleaned = segment.replace(/^\s*(?:(?:dan|lalu|kemudian)\s+|[,;.!?]\s*)+/i, '').replace(/[,.!?;\s]+$/, '').trim();
    const parsed = parseAmountSuffix(cleaned);
    const label = parsed?.label ?? cleaned;
    if (!label) {
      warnings.push('Satu item dilewati karena nama barang belum terbaca.');
      return;
    }
    if (label.length > 120) {
      warnings.push(`Item “${label.slice(0, 40)}…” dilewati karena nama barang melebihi 120 karakter.`);
      return;
    }
    const amountWarning = parsed ? undefined : `Nominal item “${label}” tidak terbaca; diisi Rp0. Perbaiki nominal sebelum menyimpan.`;
    const budgetWarning = unknownBudget ? `Budget “${unknownBudget}” tidak ditemukan. Item ini akan dicatat tanpa budget.` : undefined;
    items.push({
      label,
      amount: parsed?.amount ?? '0',
      budgetId: budget?.id ?? null,
      ...(amountWarning ? { amountWarning } : {}),
      ...(budgetWarning ? { budgetWarning } : {}),
    });
    if (amountWarning) warnings.push(amountWarning);
    if (budgetWarning) warnings.push(budgetWarning);
  };

  const parseSegment = (segment: string, finalBudget: Pick<Budget, 'id' | 'name'> | null = null) => {
    let cursor = 0;
    const unknownPattern = /\bdari\s+(?:budget\s+)?([^\s,.!?;]+)/giu;
    const unknownMatches = [...segment.matchAll(unknownPattern)];
    if (!finalBudget && unknownMatches.length === 1) {
      const unknown = unknownMatches[0]!;
      const afterName = segment.slice((unknown.index ?? 0) + unknown[0].length).trim();
      const unknownBudget = [unknown[1]!.trim(), afterName].filter(Boolean).join(' ');
      addItem(segment.slice(0, unknown.index), null, unknownBudget);
      return;
    }
    unknownPattern.lastIndex = 0;
    let unknown: RegExpExecArray | null;
    while ((unknown = unknownPattern.exec(segment)) !== null) {
      addItem(segment.slice(cursor, unknown.index), null, unknown[1]!.trim());
      cursor = unknownPattern.lastIndex;
    }
    const tail = segment.slice(cursor).trim();
    if (finalBudget) {
      if (tail) addItem(tail, finalBudget);
    } else if (tail) {
      addItem(tail, null);
      const warning = `Budget untuk item “${items.at(-1)?.label ?? tail}” tidak disebut; item akan dicatat tanpa budget.`;
      warnings.push(warning);
      const lastItem = items.at(-1);
      if (lastItem) lastItem.budgetWarning = warning;
    }
  };

  const clauses = text.split(/[\n;,!?]+/).map((clause) => clause.trim()).filter(Boolean);
  if (!clauses.length) errors.push('Ucapkan minimal satu nama barang, nominal, dan budget.');
  for (const clause of clauses) {
    const chatLine = clause.match(/^\s*(.+?)\s+-\s*(.*?)\s+-\s*(.*?)\s*$/);
    if (chatLine) {
      const label = chatLine[1]!.trim();
      const amountText = chatLine[2]!.trim();
      const budgetName = chatLine[3]!.trim();
      const budget = names.find((item) => item.name.toLocaleLowerCase('id-ID') === budgetName.toLocaleLowerCase('id-ID')) ?? null;
      addItem(`${label} ${amountText}`, budget, budgetName && !budget ? budgetName : undefined);
      if (!budgetName) {
        const warning = `Budget untuk item “${label}” tidak disebut; item akan dicatat tanpa budget.`;
        warnings.push(warning);
        const lastItem = items.at(-1);
        if (lastItem) lastItem.budgetWarning = warning;
      }
      continue;
    }
    let cursor = 0;
    if (pattern) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(clause)) !== null) {
        const segment = clause.slice(cursor, match.index).replace(/[,.!?;\s]+$/, '').trim();
        const budget = names.find((item) => item.name.toLocaleLowerCase('id-ID') === match![1]!.toLocaleLowerCase('id-ID')) ?? null;
        parseSegment(segment, budget);
        cursor = pattern.lastIndex;
      }
    }
    const leftover = clause.slice(cursor).replace(/^\s*(?:(?:dan|lalu|kemudian)\s+|[,;.!?]\s*)+/i, '').trim();
    if (leftover) parseSegment(leftover);
  }
  if (!items.length && !warnings.length && !errors.length) errors.push('Ucapkan minimal satu nama barang dan nominal.');
  if (items.length > 50) return { items: [], errors: ['Maksimal 50 item per transaksi suara.'], warnings: [] };
  return { items, errors, warnings };
}
