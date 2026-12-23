import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createInboxService } from './inbox-service';

describe('inbox service', () => {
  it('maps private inbox rows and keeps notification preferences in the workspace request', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ notification_id: 'notice-1', kind: 'bill_due', occurred_at: '2026-12-23T04:00:00Z', local_ref: 'reminder-1', read_at: null }], error: null })
      .mockResolvedValueOnce({ data: [{ kind: 'budget_threshold', enabled: true, threshold: '50000', version: 2 }], error: null })
      .mockResolvedValueOnce({ data: [{ notification_id: 'notice-1', read_at: '2026-12-23T05:00:00Z' }], error: null });
    const service = createInboxService(() => ({ rpc } as unknown as SupabaseClient));

    await expect(service.list('workspace-1')).resolves.toEqual([{
      id: 'notice-1', kind: 'bill_due', occurredAt: '2026-12-23T04:00:00Z', localRef: 'reminder-1', readAt: null,
    }]);
    await expect(service.preferences('workspace-1')).resolves.toEqual([{
      kind: 'budget_threshold', enabled: true, threshold: '50000', version: 2,
    }]);
    await expect(service.markRead('workspace-1', 'notice-1')).resolves.toBe('2026-12-23T05:00:00Z');
    expect(rpc).toHaveBeenNthCalledWith(1, 'list_notifications', {
      p_request: { workspace_id: 'workspace-1', limit: 100 },
    });
  });
});
