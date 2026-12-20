import type { SupabaseClient } from '@supabase/supabase-js';

export interface Budget {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  rolloverRule: 'carry' | 'reset';
  opening: number;
  allocated: number;
  spent: number;
  balance: number;
}

export interface BudgetOverview {
  periodId: string;
  version: number;
  eligibleCash: number;
  savings: number;
  unallocated: number;
  available: number;
  deficit: number;
  budgets: Budget[];
}

function mapBudget(row: Record<string, unknown>): Budget {
  return {
    id: String(row.budget_id),
    name: String(row.name),
    categoryId: row.category_id ? String(row.category_id) : null,
    categoryName: row.category_name ? String(row.category_name) : null,
    rolloverRule: row.rollover_rule === 'reset' ? 'reset' : 'carry',
    opening: Number(row.opening ?? 0),
    allocated: Number(row.allocated ?? 0),
    spent: Number(row.spent ?? 0),
    balance: Number(row.balance ?? 0),
  };
}

export function createBudgetService(getClient: () => SupabaseClient | null) {
  return {
    async overview(workspaceId: string, periodId: string): Promise<BudgetOverview> {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('get_budget_overview', {
        p_request: { workspace_id: workspaceId, period_id: periodId },
      });
      if (error) throw error;
      const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
      return {
        periodId: String(row?.period_id ?? periodId),
        version: Number(row?.version ?? 1),
        eligibleCash: Number(row?.eligible_cash ?? 0),
        savings: Number(row?.savings ?? 0),
        unallocated: Number(row?.unallocated ?? 0),
        available: Number(row?.available ?? 0),
        deficit: Number(row?.deficit ?? 0),
        budgets: Array.isArray(row?.budgets)
          ? (row.budgets as unknown[]).map((budget) => mapBudget(budget as Record<string, unknown>))
          : [],
      };
    },
    async save(
      workspaceId: string,
      input: {
        id?: string;
        name: string;
        rolloverRule: 'carry' | 'reset';
      },
    ) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('save_budget', {
        p_request: {
          workspace_id: workspaceId,
          budget_id: input.id,
          name: input.name,
          rollover_rule: input.rolloverRule,
        },
      });
      if (error) throw error;
      const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
      return String(row.budget_id);
    },
    async allocate(
      workspaceId: string,
      input: { periodId: string; budgetId: string; amount: string; key: string },
    ) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('allocate_budget', {
        p_request: {
          workspace_id: workspaceId,
          period_id: input.periodId,
          budget_id: input.budgetId,
          amount: input.amount,
          idempotency_key: input.key,
        },
      });
      if (error) throw error;
    },
    async transfer(
      workspaceId: string,
      input: {
        periodId: string;
        sourceBudgetId: string;
        destinationBudgetId: string;
        amount: string;
        key: string;
      },
    ) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('transfer_budget', {
        p_request: {
          workspace_id: workspaceId,
          period_id: input.periodId,
          source_budget_id: input.sourceBudgetId,
          destination_budget_id: input.destinationBudgetId,
          amount: input.amount,
          idempotency_key: input.key,
        },
      });
      if (error) throw error;
    },
  };
}
