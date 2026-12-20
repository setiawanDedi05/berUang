import type { SupabaseClient } from '@supabase/supabase-js';
import type { BudgetOverview } from '@/features/budget';
import type { Account } from '@/features/account';
import type { Transaction } from '@/features/transaction';

export interface DashboardSnapshot {
  cash: number;
  income: number;
  expense: number;
  unallocated: number;
  deficit: number;
  asOf: string;
}

export function createDashboardService(getClient: () => SupabaseClient | null) {
  return {
    async load(workspaceId: string, periodId: string): Promise<{
      summary: DashboardSnapshot;
      budget: BudgetOverview;
      accounts: Account[];
      transactions: Transaction[];
    }> {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const request = { workspace_id: workspaceId, period_id: periodId };
      const [dashboardResult, budgetResult, accountsResult, transactionsResult, membersResult] =
        await Promise.all([
          client.rpc('get_dashboard', { p_request: request }),
          client.rpc('get_budget_overview', { p_request: request }),
          client.rpc('list_accounts', { p_request: { workspace_id: workspaceId } }),
          client.rpc('list_transactions', { p_request: { ...request, limit: 100 } }),
          client.from('v_members').select('user_id,display_name').eq('workspace_id', workspaceId).eq('status', 'active'),
        ]);
      for (const result of [dashboardResult, budgetResult, accountsResult, transactionsResult, membersResult]) {
        if (result.error) throw result.error;
      }
      const dashboard = (Array.isArray(dashboardResult.data)
        ? dashboardResult.data[0]
        : dashboardResult.data) as Record<string, unknown> | undefined;
      if (!dashboard) throw new Error('Periode aktif belum tersedia.');
      const budgetRow = (Array.isArray(budgetResult.data)
        ? budgetResult.data[0]
        : budgetResult.data) as Record<string, unknown> | undefined;
      const budget = {
        periodId,
        version: Number(budgetRow?.version ?? 1),
        eligibleCash: Number(budgetRow?.eligible_cash ?? 0),
        savings: Number(budgetRow?.savings ?? 0),
        unallocated: Number(budgetRow?.unallocated ?? 0),
        available: Number(budgetRow?.available ?? 0),
        deficit: Number(budgetRow?.deficit ?? 0),
        budgets: Array.isArray(budgetRow?.budgets)
          ? budgetRow.budgets.map((raw) => {
              const row = raw as Record<string, unknown>;
              return {
                id: String(row.budget_id),
                name: String(row.name),
                categoryId: row.category_id ? String(row.category_id) : null,
                categoryName: row.category_name ? String(row.category_name) : null,
                rolloverRule: row.rollover_rule === 'reset' ? 'reset' as const : 'carry' as const,
                opening: Number(row.opening ?? 0),
                allocated: Number(row.allocated ?? 0),
                spent: Number(row.spent ?? 0),
                balance: Number(row.balance ?? 0),
              };
            })
          : [],
      };
      const accounts = ((accountsResult.data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.account_id),
        name: String(row.name),
        type: String(row.type),
        ownerLabel: row.owner_label ? String(row.owner_label) : null,
        balance: Number(row.balance ?? 0),
        version: Number(row.account_version ?? 1),
        archivedAt: row.archived_at ? String(row.archived_at) : null,
      }));
      const memberNames = new Map(((membersResult.data ?? []) as Record<string, unknown>[]).map((row) => [String(row.user_id), String(row.display_name)]));
      const transactions = ((transactionsResult.data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.transaction_id),
        type: row.type as Transaction['type'],
        accountId: String((row.account_ids as string[] | undefined)?.[0] ?? ''),
        accountIds: (row.account_ids as string[] | undefined) ?? [],
        rootId: String(row.root_id ?? row.transaction_id),
        version: Number(row.version ?? 1),
        status: row.status as Transaction['status'],
        amount: Number(row.amount ?? 0),
        signedAmount: Number(row.signed_amount ?? 0),
        date: String(row.effective_date),
        periodId: row.period_id ? String(row.period_id) : null,
        createdAt: String(row.created_at ?? ''),
        memberId: row.member_id ? String(row.member_id) : null,
        memberName: row.member_id ? memberNames.get(String(row.member_id)) ?? 'Anggota' : null,
        note: row.note ? String(row.note) : null,
        splits: Array.isArray(row.splits)
          ? (row.splits as Record<string, unknown>[]).map((split) => ({
              itemName: split.item_name ? String(split.item_name) : null,
              categoryId: split.category_id ? String(split.category_id) : null,
              categoryName: String(split.category_name ?? 'Tanpa budget'),
              budgetId: split.budget_id ? String(split.budget_id) : null,
              amount: Number(split.amount),
            }))
          : [],
      }));
      return {
        summary: {
          cash: Number(dashboard.cash ?? 0),
          income: Number(dashboard.income ?? 0),
          expense: Number(dashboard.expense ?? 0),
          unallocated: Number(dashboard.unallocated ?? 0),
          deficit: Number(dashboard.deficit ?? 0),
          asOf: String(dashboard.as_of ?? ''),
        },
        budget,
        accounts,
        transactions,
      };
    },
  };
}
