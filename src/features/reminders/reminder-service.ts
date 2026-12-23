import type { SupabaseClient } from '@supabase/supabase-js';

export interface ReminderTemplate {
  name: string;
  amount: string | null;
  note: string | null;
  budgetId: string | null;
}

export interface MonthlyReminder {
  id: string;
  dayOfMonth: number;
  nextDueDate: string;
  template: ReminderTemplate;
  version: number;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function mapReminder(value: unknown): MonthlyReminder {
  const item = object(value);
  const template = object(item.template);
  return {
    id: String(item.reminder_id ?? ''),
    dayOfMonth: Number(item.day_of_month ?? 1),
    nextDueDate: String(item.next_due_date ?? ''),
    version: Number(item.version ?? 1),
    template: {
      name: String(template.name ?? ''),
      amount: template.amount == null ? null : String(template.amount),
      note: template.note == null ? null : String(template.note),
      budgetId: template.budget_id == null ? null : String(template.budget_id),
    },
  };
}

export function createReminderService(getClient: () => SupabaseClient | null) {
  const client = () => {
    const instance = getClient();
    if (!instance) throw new Error('Konfigurasi layanan belum tersedia.');
    return instance;
  };
  return {
    async list(workspaceId: string): Promise<MonthlyReminder[]> {
      const { data, error } = await client().rpc('list_reminders', {
        p_request: { workspace_id: workspaceId },
      });
      if (error) throw error;
      return Array.isArray(data) ? data.map(mapReminder) : [];
    },
    async save(workspaceId: string, value: {
      id?: string;
      dayOfMonth: number;
      template: ReminderTemplate;
    }): Promise<void> {
      const { error } = await client().rpc('save_reminder', {
        p_request: {
          workspace_id: workspaceId,
          reminder_id: value.id,
          day_of_month: String(value.dayOfMonth),
          template: {
            name: value.template.name,
            amount: value.template.amount,
            note: value.template.note,
            budget_id: value.template.budgetId,
          },
        },
      });
      if (error) throw error;
    },
  };
}
