import type { SupabaseClient } from '@supabase/supabase-js';

export interface InboxItem {
  id: string;
  kind: 'partner_transaction' | 'budget_threshold' | 'bill_due';
  occurredAt: string;
  localRef: string | null;
  readAt: string | null;
}

export interface InboxPreference {
  kind: InboxItem['kind'];
  enabled: boolean;
  threshold: string | null;
  version: number;
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') as Record<string, unknown>[] : [];
}

export function createInboxService(getClient: () => SupabaseClient | null) {
  function client() {
    const instance = getClient();
    if (!instance) throw new Error('Konfigurasi layanan belum tersedia.');
    return instance;
  }
  return {
    async list(workspaceId: string): Promise<InboxItem[]> {
      const { data, error } = await client().rpc('list_notifications', {
        p_request: { workspace_id: workspaceId, limit: 100 },
      });
      if (error) throw error;
      return rows(data).map((item) => ({
        id: String(item.notification_id ?? ''),
        kind: item.kind as InboxItem['kind'],
        occurredAt: String(item.occurred_at ?? ''),
        localRef: item.local_ref == null ? null : String(item.local_ref),
        readAt: item.read_at == null ? null : String(item.read_at),
      }));
    },
    async markRead(workspaceId: string, notificationId: string): Promise<string> {
      const { data, error } = await client().rpc('mark_notification_read', {
        p_request: { workspace_id: workspaceId, notification_id: notificationId },
      });
      if (error) throw error;
      const result = rows(data)[0];
      if (!result?.read_at) throw new Error('Notifikasi tidak dapat ditandai dibaca.');
      return String(result.read_at);
    },
    async preferences(workspaceId: string): Promise<InboxPreference[]> {
      const { data, error } = await client().rpc('get_notification_preferences', {
        p_request: { workspace_id: workspaceId },
      });
      if (error) throw error;
      return rows(data).map((item) => ({
        kind: item.kind as InboxItem['kind'],
        enabled: Boolean(item.enabled),
        threshold: item.threshold == null ? null : String(item.threshold),
        version: Number(item.version ?? 0),
      }));
    },
    async setPreference(workspaceId: string, kind: InboxItem['kind'], enabled: boolean, threshold?: string): Promise<void> {
      const { error } = await client().rpc('set_notification_preference', {
        p_request: { workspace_id: workspaceId, kind, enabled, threshold: threshold ?? null },
      });
      if (error) throw error;
    },
  };
}
