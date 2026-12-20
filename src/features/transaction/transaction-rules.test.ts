import { describe, expect, it } from 'vitest';
import { hasDuplicateSplitCategory, isSplitTotalValid } from './transaction-rules';

describe('transaction split rules', () => {
  it('accepts exact split totals', () => {
    expect(
      isSplitTotalValid('150000', [
        { categoryId: 'food', amount: '100000' },
        { categoryId: 'transport', amount: '50000' },
      ]),
    ).toBe(true);
  });

  it('rejects a split total that differs by one rupiah', () => {
    expect(
      isSplitTotalValid('150000', [
        { categoryId: 'food', amount: '99999' },
        { categoryId: 'transport', amount: '50000' },
      ]),
    ).toBe(false);
  });

  it('rejects the same category more than once', () => {
    expect(
      hasDuplicateSplitCategory([
        { categoryId: 'food', amount: '50000' },
        { categoryId: 'food', amount: '50000' },
      ]),
    ).toBe(true);
  });
});
