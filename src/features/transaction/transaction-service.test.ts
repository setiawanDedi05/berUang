import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createTransactionService } from './transaction-service';

describe('transaction history service', () => {
  it('passes the stable date, timestamp and transaction cursor to the authorized RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const service = createTransactionService(() => ({ rpc }) as unknown as SupabaseClient);

    await service.list('workspace-id', {
      periodId: 'period-id',
      budgetId: 'budget-id',
      limit: 100,
      beforeDate: '2026-12-10',
      beforeCreatedAt: '2026-12-10T07:30:00.000Z',
      beforeTransactionId: 'transaction-id',
    });

    expect(rpc).toHaveBeenCalledWith('list_transactions', {
      p_request: {
        workspace_id: 'workspace-id',
        period_id: 'period-id',
        budget_id: 'budget-id',
        limit: 100,
        before_date: '2026-12-10',
        before_created_at: '2026-12-10T07:30:00.000Z',
        before_transaction_id: 'transaction-id',
      },
    });
  });

  it('posts confirmed receipt items and their required budgets through the atomic receipt RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const service = createTransactionService(() => ({ rpc }) as unknown as SupabaseClient);

    await service.postReceipt('workspace-id', {
      accountId: 'account-id',
      amount: '30000',
      date: '2026-12-23',
      key: 'receipt-idempotency-key',
      merchant: 'Toko Uji',
      items: [
        { label: 'Susu', quantity: '1', amount: '10000', budgetId: 'budget-a' },
        { label: 'Roti', quantity: '2', amount: '20000', budgetId: 'budget-b' },
      ],
    });

    expect(rpc).toHaveBeenCalledWith('post_receipt_transaction', {
      p_request: {
        workspace_id: 'workspace-id',
        account_id: 'account-id',
        type: 'expense',
        amount: '30000',
        effective_date: '2026-12-23',
        idempotency_key: 'receipt-idempotency-key',
        note: 'Struk · Toko Uji',
        splits: [
          { category_id: null, budget_id: 'budget-a', item_name: 'Susu', amount: '10000' },
          { category_id: null, budget_id: 'budget-b', item_name: 'Roti', amount: '20000' },
        ],
        receipt: {
          confirmed: true,
          merchant: 'Toko Uji',
          items: [
            { label: 'Susu', quantity: '1', amount: '10000', budget_id: 'budget-a' },
            { label: 'Roti', quantity: '2', amount: '20000', budget_id: 'budget-b' },
          ],
        },
      },
    });
  });

  it('posts several spoken items with optional budgets through the dedicated voice RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const service = createTransactionService(() => ({ rpc }) as unknown as SupabaseClient);

    await service.postVoice('workspace-id', {
      accountId: 'account-id',
      amount: '35000',
      date: '2026-12-23',
      key: 'voice-idempotency-key',
      items: [
        { label: 'Indomie goreng', amount: '10000', budgetId: 'food-budget' },
        { label: 'Minyak goreng', amount: '20000', budgetId: 'kitchen-budget' },
        { label: 'Roti', amount: '5000', budgetId: null },
      ],
    });

    expect(rpc).toHaveBeenCalledWith('post_voice_transaction', {
      p_request: {
        workspace_id: 'workspace-id',
        account_id: 'account-id',
        amount: '35000',
        effective_date: '2026-12-23',
        idempotency_key: 'voice-idempotency-key',
        items: [
          { label: 'Indomie goreng', amount: '10000', budget_id: 'food-budget' },
          { label: 'Minyak goreng', amount: '20000', budget_id: 'kitchen-budget' },
          { label: 'Roti', amount: '5000', budget_id: null },
        ],
      },
    });
  });
});
