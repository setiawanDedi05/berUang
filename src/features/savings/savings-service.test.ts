import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSavingsService } from './savings-service';

describe('savings service', () => {
  it('keeps large rupiah values exact while mapping goals and history', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ goal_id: 'goal-1', name: 'Dana darurat', target_amount: '9007199254740993', target_date: null, balance: '7' }], error: null })
      .mockResolvedValueOnce({ data: [{ entry_id: 'entry-1', transaction_id: 'tx-1', effective_date: '2026-12-23', amount_signed: '-3' }], error: null });
    const service = createSavingsService(() => ({ rpc } as unknown as SupabaseClient));

    await expect(service.list('workspace-1')).resolves.toEqual([{
      id: 'goal-1', name: 'Dana darurat', targetAmount: '9007199254740993', targetDate: null, balance: '7',
    }]);
    await expect(service.entries('workspace-1', 'goal-1')).resolves.toEqual([{
      id: 'entry-1', transactionId: 'tx-1', effectiveDate: '2026-12-23', amountSigned: '-3',
    }]);
    expect(rpc).toHaveBeenNthCalledWith(1, 'list_savings_goals', {
      p_request: { workspace_id: 'workspace-1' },
    });
  });

  it('sends idempotency keys with virtual deposit and withdrawal RPCs', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const service = createSavingsService(() => ({ rpc } as unknown as SupabaseClient));

    await service.deposit('workspace-1', 'goal-1', '25', 'key-1');
    await service.withdraw('workspace-1', 'goal-1', '10', 'key-2');

    expect(rpc).toHaveBeenNthCalledWith(1, 'allocate_savings', {
      p_request: { workspace_id: 'workspace-1', goal_id: 'goal-1', amount: '25', idempotency_key: 'key-1' },
    });
    expect(rpc).toHaveBeenNthCalledWith(2, 'withdraw_savings', {
      p_request: { workspace_id: 'workspace-1', goal_id: 'goal-1', amount: '10', idempotency_key: 'key-2' },
    });
  });
});
