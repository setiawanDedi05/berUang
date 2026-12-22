import type { SupabaseClient } from '@supabase/supabase-js';

export interface PushKeys {
  p256dh: string;
  auth: string;
}

export interface NotificationPreference {
  kind: 'partner_transaction';
  enabled: boolean;
  version: number;
}

export function createPushService(getClient: () => SupabaseClient | null) {
  function clientOrThrow() {
    const client = getClient();
    if (!client) throw new Error('Layanan push belum tersedia. Coba lagi setelah halaman dimuat.');
    return client;
  }

  return {
    async listSubscriptions(): Promise<string[]> {
      const { data, error } = await clientOrThrow().from('v_my_push_subscriptions').select('id');
      if (error) throw error;
      return (data ?? []).map((row) => String(row.id));
    },

    async register(endpoint: string, keys: PushKeys): Promise<string> {
      const { data, error } = await clientOrThrow().rpc('register_my_push_subscription', {
        p_request: { endpoint, keys },
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.subscription_id) throw new Error('Langganan push tidak dapat disimpan.');
      return String(row.subscription_id);
    },

    async revoke(endpoint: string): Promise<void> {
      const { data, error } = await clientOrThrow().rpc('revoke_my_push_subscription', {
        p_request: { endpoint },
      });
      if (error) throw error;
      if (data === false) throw new Error('ENDPOINT_BOUND_TO_ANOTHER_USER');
    },

    async getSubscriptionId(endpoint: string): Promise<string | null> {
      const { data, error } = await clientOrThrow().rpc('get_my_push_subscription_id', {
        p_request: { endpoint },
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return row?.subscription_id ? String(row.subscription_id) : null;
    },

    async revokeById(subscriptionId: string): Promise<void> {
      const { error } = await clientOrThrow().rpc('revoke_my_push_subscription_by_id', {
        p_subscription_id: subscriptionId,
      });
      if (error) throw error;
    },

    async getPreference(workspaceId: string): Promise<NotificationPreference> {
      const { data, error } = await clientOrThrow().rpc('get_notification_preferences', {
        p_request: { workspace_id: workspaceId },
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data.find((item) => item.kind === 'partner_transaction') : null;
      return {
        kind: 'partner_transaction',
        enabled: Boolean(row?.enabled),
        version: Number(row?.version ?? 0),
      };
    },

    async setPreference(workspaceId: string, enabled: boolean): Promise<NotificationPreference> {
      const { data, error } = await clientOrThrow().rpc('set_notification_preference', {
        p_request: { workspace_id: workspaceId, kind: 'partner_transaction', enabled },
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return {
        kind: 'partner_transaction',
        enabled: Boolean(row?.enabled),
        version: Number(row?.version ?? 0),
      };
    },
  };
}
