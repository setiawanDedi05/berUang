export interface TransactionSplitInput {
  categoryId: string;
  amount: string;
}

export function isSplitTotalValid(total: string, splits: TransactionSplitInput[]): boolean {
  try {
    const expected = BigInt(total || '0');
    const actual = splits.reduce((sum, split) => sum + BigInt(split.amount || '0'), 0n);
    return expected > 0n && actual === expected;
  } catch {
    return false;
  }
}

export function hasDuplicateSplitCategory(splits: TransactionSplitInput[]): boolean {
  const categoryIds = splits.map((split) => split.categoryId).filter(Boolean);
  return new Set(categoryIds).size !== categoryIds.length;
}
