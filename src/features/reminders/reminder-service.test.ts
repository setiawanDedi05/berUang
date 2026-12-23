import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createReminderService } from './reminder-service';

describe('reminder service', () => {
  it('maps the monthly template and sends a workspace-scoped edit', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ reminder_id: 'reminder-1', day_of_month: 31, next_due_date: '2027-01-31', version: 2, template: { name: 'Internet', amount: '45000', note: null, budget_id: null } }], error: null })
      .mockResolvedValueOnce({ data: [{ reminder_id: 'reminder-1', workspace_version: 3, next_due_date: '2027-01-30' }], error: null });
    const service = createReminderService(() => ({ rpc } as unknown as SupabaseClient));

    await expect(service.list('workspace-1')).resolves.toEqual([{
      id: 'reminder-1', dayOfMonth: 31, nextDueDate: '2027-01-31', version: 2,
      template: { name: 'Internet', amount: '45000', note: null, budgetId: null },
    }]);
    await service.save('workspace-1', {
      id: 'reminder-1', dayOfMonth: 30,
      template: { name: 'Internet rumah', amount: '46000', note: null, budgetId: null },
    });
    expect(rpc).toHaveBeenNthCalledWith(2, 'save_reminder', {
      p_request: {
        workspace_id: 'workspace-1', reminder_id: 'reminder-1', day_of_month: '30',
        template: { name: 'Internet rumah', amount: '46000', note: null, budget_id: null },
      },
    });
  });
});
