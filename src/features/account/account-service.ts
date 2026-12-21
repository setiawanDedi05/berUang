import type { SupabaseClient } from '@supabase/supabase-js';

export interface Account {
  id: string;
  name: string;
  type: string;
  ownerLabel: string | null;
  balance: number;
  version: number;
  archivedAt: string | null;
}

export function createAccountService(getClient: () => SupabaseClient | null) {
  return {
    async list(workspaceId: string, periodId: string): Promise<Account[]> {
      const client = getClient();
      if (!client) return [];
      const { data, error } = await client.rpc('list_accounts', {
        p_request: { workspace_id: workspaceId, period_id: periodId },
      });
      if (error) throw error;
      return ((data ?? []) as unknown[]).map((raw) => {
        const row = raw as Record<string, unknown>;
        return {
          id: String(row.account_id),
          name: String(row.name),
          type: String(row.type),
          ownerLabel: row.owner_label ? String(row.owner_label) : null,
          balance: Number(row.balance),
          version: Number(row.account_version ?? 1),
          archivedAt: row.archived_at ? String(row.archived_at) : null,
        };
      });
    },

    async create(
      workspaceId: string,
      periodId: string,
      input: {
        accountId?: string;
        name: string;
        type: string;
        amount: string;
        key: string;
        openingDate: string;
        ownerLabel?: string;
      },
    ) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('save_account', {
        p_request: {
          workspace_id: workspaceId,
          period_id: periodId,
          account_id: input.accountId,
          name: input.name,
          type: input.type,
          owner_label: input.ownerLabel || null,
        },
      });
      if (error) throw error;
      if (!input.accountId && input.amount && input.amount !== '0') {
        const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
        const opening = await client.rpc('post_transaction', {
          p_request: {
            workspace_id: workspaceId,
            type: 'opening',
            account_id: row.account_id,
            amount: input.amount,
            effective_date: input.openingDate,
            idempotency_key: input.key,
          },
        });
        if (opening.error) throw opening.error;
      }
    },

    async archive(workspaceId: string, accountId: string) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('archive_account', {
        p_request: { workspace_id: workspaceId, account_id: accountId },
      });
      if (error) throw error;
    },

    async reconcile(
      workspaceId: string,
      input: {
        accountId: string;
        expectedVersion: number;
        observedBalance: string;
        reason: string;
        key: string;
      },
    ) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('reconcile_account', {
        p_request: {
          workspace_id: workspaceId,
          account_id: input.accountId,
          expected_version: String(input.expectedVersion),
          observed_balance: input.observedBalance,
          reason: input.reason,
          idempotency_key: input.key,
        },
      });
      if (error) throw error;
    },
  };
}
