import type { SupabaseClient } from '@supabase/supabase-js';

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: string;
  targetDate: string | null;
  balance: string;
}

export interface SavingsEntry {
  id: string;
  transactionId: string;
  effectiveDate: string;
  amountSigned: string;
}

function row(data: unknown): Record<string, unknown> {
  const result = Array.isArray(data) ? data[0] : data;
  return result && typeof result === 'object' ? result as Record<string, unknown> : {};
}

function mapGoal(value: unknown): SavingsGoal {
  const item = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    id: String(item.goal_id ?? ''),
    name: String(item.name ?? ''),
    targetAmount: String(item.target_amount ?? '0'),
    targetDate: item.target_date ? String(item.target_date) : null,
    balance: String(item.balance ?? '0'),
  };
}

function mapEntry(value: unknown): SavingsEntry {
  const item = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    id: String(item.entry_id ?? ''),
    transactionId: String(item.transaction_id ?? ''),
    effectiveDate: String(item.effective_date ?? ''),
    amountSigned: String(item.amount_signed ?? '0'),
  };
}

export function createSavingsService(getClient: () => SupabaseClient | null) {
  function clientOrThrow() {
    const client = getClient();
    if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
    return client;
  }

  return {
    async list(workspaceId: string): Promise<SavingsGoal[]> {
      const { data, error } = await clientOrThrow().rpc('list_savings_goals', {
        p_request: { workspace_id: workspaceId },
      });
      if (error) throw error;
      return Array.isArray(data) ? data.map(mapGoal) : [];
    },
    async entries(workspaceId: string, goalId: string): Promise<SavingsEntry[]> {
      const { data, error } = await clientOrThrow().rpc('list_savings_entries', {
        p_request: { workspace_id: workspaceId, goal_id: goalId, limit: 50 },
      });
      if (error) throw error;
      return Array.isArray(data) ? data.map(mapEntry) : [];
    },
    async save(workspaceId: string, input: {
      id?: string;
      name: string;
      targetAmount: string;
      targetDate: string | null;
    }): Promise<string> {
      const { data, error } = await clientOrThrow().rpc('save_savings_goal', {
        p_request: {
          workspace_id: workspaceId,
          goal_id: input.id,
          name: input.name,
          target_amount: input.targetAmount,
          target_date: input.targetDate,
        },
      });
      if (error) throw error;
      return String(row(data).goal_id ?? '');
    },
    async deposit(workspaceId: string, goalId: string, amount: string, key: string): Promise<void> {
      const { error } = await clientOrThrow().rpc('allocate_savings', {
        p_request: { workspace_id: workspaceId, goal_id: goalId, amount, idempotency_key: key },
      });
      if (error) throw error;
    },
    async withdraw(workspaceId: string, goalId: string, amount: string, key: string): Promise<void> {
      const { error } = await clientOrThrow().rpc('withdraw_savings', {
        p_request: { workspace_id: workspaceId, goal_id: goalId, amount, idempotency_key: key },
      });
      if (error) throw error;
    },
  };
}
