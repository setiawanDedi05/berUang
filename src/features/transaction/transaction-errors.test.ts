import { describe, expect, it } from 'vitest';
import { humanizeTransactionError, humanizeTransferError } from './transaction-errors';

describe('transaction error messages', () => {
  it('explains insufficient funds', () => {
    expect(humanizeTransactionError(new Error('INSUFFICIENT_FUNDS'))).toContain(
      'Saldo rekening tidak mencukupi',
    );
    expect(humanizeTransactionError({ code: 'P0001', message: 'INSUFFICIENT_FUNDS' })).toContain(
      'Saldo rekening tidak mencukupi',
    );
  });

  it('explains an invalid split', () => {
    expect(humanizeTransactionError(new Error('INVALID_SPLIT'))).toContain(
      'Pembagian transaksi tidak valid',
    );
  });

  it('classifies transfer errors', () => {
    expect(humanizeTransferError(new Error('INVALID_REQUEST'))).toContain(
      'Rekening sumber dan tujuan harus berbeda',
    );
    expect(humanizeTransferError(new Error('INSUFFICIENT_FUNDS'))).toContain(
      'Saldo rekening sumber tidak mencukupi',
    );
  });
});
