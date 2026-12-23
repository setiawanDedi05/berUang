import type { SupabaseClient } from '@supabase/supabase-js';

export interface TransactionSplit {
  itemName: string | null;
  categoryId: string | null;
  categoryName: string;
  budgetId: string | null;
  amount: number;
}

export interface Transaction {
  id: string;
  type: 'income' | 'expense' | 'opening' | 'transfer' | 'reversal' | 'adjustment';
  accountId: string;
  accountIds: string[];
  rootId: string;
  version: number;
  status: 'active' | 'superseded' | 'reversed';
  amount: number;
  signedAmount: number;
  date: string;
  periodId: string | null;
  createdAt: string;
  memberId: string | null;
  memberName?: string | null;
  note: string | null;
  splits: TransactionSplit[];
}

export function createTransactionService(getClient: () => SupabaseClient | null) {
  return {
    async list(
      workspaceId: string,
      filters: { periodId?: string; budgetId?: string; limit?: number; beforeDate?: string; beforeCreatedAt?: string; beforeTransactionId?: string } = {},
    ): Promise<Transaction[]> {
      const client = getClient();
      if (!client) return [];
      const { data, error } = await client.rpc('list_transactions', {
        p_request: {
          workspace_id: workspaceId,
          period_id: filters.periodId,
          budget_id: filters.budgetId,
          limit: filters.limit ?? 100,
          before_date: filters.beforeDate,
          before_created_at: filters.beforeCreatedAt,
          before_transaction_id: filters.beforeTransactionId,
        },
      });
      if (error) throw error;
      return ((data ?? []) as unknown[]).map((row) => {
        const item = row as Record<string, unknown>;
        return {
          id: String(item.transaction_id),
          type: item.type as Transaction['type'],
          amount: Number(item.amount),
          signedAmount: Number(item.signed_amount ?? item.amount),
          date: String(item.effective_date),
          periodId: item.period_id ? String(item.period_id) : null,
          createdAt: String(item.created_at ?? ''),
          memberId: item.member_id ? String(item.member_id) : null,
          accountIds: (item.account_ids as string[] | undefined) ?? [String(item.account_id ?? '')],
          accountId: String(
            ((item.account_ids as string[] | undefined) ?? [String(item.account_id ?? '')])[0] ?? '',
          ),
          rootId: String(item.root_id ?? item.transaction_id),
          version: Number(item.version ?? 1),
          status: (item.status as Transaction['status'] | undefined) ?? 'active',
          note: item.note ? String(item.note) : null,
          splits: this.mapSplits(item.splits),
        };
      });
    },
    async get(workspaceId: string, transactionId: string): Promise<Transaction | null> {
      const client = getClient();
      if (!client) return null;
      const { data, error } = await client.rpc('get_transaction', {
        p_request: { workspace_id: workspaceId, transaction_id: transactionId },
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) return null;
      const item = row as Record<string, unknown>;
      const accountIds = (item.account_ids as string[] | undefined) ?? [];
      return {
        id: String(item.transaction_id),
        type: item.type as Transaction['type'],
        accountId: String(accountIds[0] ?? ''),
        accountIds,
        rootId: String(item.root_id ?? item.transaction_id),
        version: Number(item.version ?? 1),
        status: (item.status as Transaction['status'] | undefined) ?? 'active',
        amount: Number(item.amount),
        signedAmount: Number(item.signed_amount ?? item.amount),
        date: String(item.effective_date),
        periodId: item.period_id ? String(item.period_id) : null,
        createdAt: String(item.created_at ?? ''),
        memberId: item.member_id ? String(item.member_id) : null,
        note: item.note ? String(item.note) : null,
        splits: this.mapSplits(item.splits),
      };
    },
    async post(workspaceId: string, input: { accountId: string; type: 'income' | 'expense'; amount: string; date: string; key: string; note?: string; splits: { itemName?: string | null; categoryId: string | null; budgetId: string | null; amount: string }[] }) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('post_transaction', {
        p_request: {
          workspace_id: workspaceId,
          account_id: input.accountId,
          type: input.type,
          amount: input.amount,
          effective_date: input.date,
          idempotency_key: input.key,
          note: input.note ?? null,
          splits: input.splits.map((split) => ({
            category_id: split.categoryId,
            budget_id: split.budgetId,
            item_name: split.itemName?.trim() || null,
            amount: split.amount,
          })),
        },
      });
      if (error) throw error;
    },
    async postReceipt(workspaceId: string, input: {
      accountId: string;
      amount: string;
      date: string;
      key: string;
      merchant: string;
      items: { label: string; quantity: string; amount: string; budgetId: string }[];
    }) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('post_receipt_transaction', {
        p_request: {
          workspace_id: workspaceId,
          account_id: input.accountId,
          type: 'expense',
          amount: input.amount,
          effective_date: input.date,
          idempotency_key: input.key,
          note: input.merchant.trim() ? `Struk · ${input.merchant.trim()}` : 'Transaksi dari scan struk',
          splits: input.items.map((item) => ({
            category_id: null,
            budget_id: item.budgetId,
            item_name: item.label.trim(),
            amount: item.amount,
          })),
          receipt: {
            confirmed: true,
            merchant: input.merchant.trim() || null,
            items: input.items.map((item) => ({
              label: item.label.trim(),
              quantity: item.quantity,
              amount: item.amount,
              budget_id: item.budgetId,
            })),
          },
        },
      });
      if (error) throw error;
    },
    async postVoice(workspaceId: string, input: {
      accountId: string;
      amount: string;
      date: string;
      key: string;
      items: { label: string; amount: string; budgetId: string | null }[];
    }) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('post_voice_transaction', {
        p_request: {
          workspace_id: workspaceId,
          account_id: input.accountId,
          amount: input.amount,
          effective_date: input.date,
          idempotency_key: input.key,
          items: input.items.map((item) => ({
            label: item.label.trim(),
            amount: item.amount,
            budget_id: item.budgetId,
          })),
        },
      });
      if (error) throw error;
    },
    async transfer(
      workspaceId: string,
      input: {
        sourceAccountId: string;
        destinationAccountId: string;
        amount: string;
        date: string;
        key: string;
        note?: string;
      },
    ) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('transfer_accounts', {
        p_request: {
          workspace_id: workspaceId,
          source_account_id: input.sourceAccountId,
          destination_account_id: input.destinationAccountId,
          amount: input.amount,
          effective_date: input.date,
          idempotency_key: input.key,
          note: input.note ?? null,
        },
      });
      if (error) throw error;
    },
    async reverse(workspaceId: string, input: { rootId: string; reason: string }) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('reverse_transaction', {
        p_request: {
          workspace_id: workspaceId,
          root_id: input.rootId,
          reason: input.reason,
        },
      });
      if (error) throw error;
    },
    async revise(
      workspaceId: string,
      input: {
        rootId: string;
        reason: string;
        replacement: { operation: 'post_transaction' | 'transfer_accounts'; payload: Record<string, unknown> };
      },
    ) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('revise_transaction', {
        p_request: {
          workspace_id: workspaceId,
          root_id: input.rootId,
          reason: input.reason,
          replacement: input.replacement,
        },
      });
      if (error) throw error;
    },
    mapSplits(value: unknown): TransactionSplit[] {
      if (!Array.isArray(value)) return [];
      return value.map((split) => {
        const item = split as Record<string, unknown>;
        const category = item.categories as Record<string, unknown> | undefined;
        return {
          itemName: item.item_name ? String(item.item_name) : null,
          categoryId: item.category_id ? String(item.category_id) : null,
          categoryName: String(item.category_name ?? category?.name ?? 'Budget'),
          budgetId: item.budget_id ? String(item.budget_id) : null,
          amount: Number(item.amount),
        };
      });
    },
  };
}
