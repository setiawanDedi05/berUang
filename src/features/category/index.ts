import type { SupabaseClient } from '@supabase/supabase-js';

export interface Category {
  id: string;
  name: string;
  version: number;
}

export function createCategoryService(getClient: () => SupabaseClient | null) {
  return {
    async list(workspaceId: string): Promise<Category[]> {
      const client = getClient();
      if (!client) return [];
      const { data, error } = await client.rpc('list_categories', {
        p_request: { workspace_id: workspaceId },
      });
      if (error) throw error;
      return ((data ?? []) as unknown[]).map((value) => {
        const row = value as Record<string, unknown>;
        return {
          id: String(row.category_id),
          name: String(row.name),
          version: Number(row.category_version),
        };
      });
    },
    async save(workspaceId: string, input: { id?: string; name: string }): Promise<void> {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('save_category', {
        p_request: {
          workspace_id: workspaceId,
          category_id: input.id ?? null,
          name: input.name.trim(),
        },
      });
      if (error) throw error;
    },
  };
}
