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
});
