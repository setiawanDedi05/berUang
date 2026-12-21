import type { SupabaseClient } from '@supabase/supabase-js';

export interface Period {
  id: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
  version: number;
}

export function createPeriodService(getClient: () => SupabaseClient | null) {
  return {
    async list(workspaceId: string): Promise<Period[]> {
      const client = getClient();
      if (!client) return [];
      const { data, error } = await client
        .from('v_periods')
        .select('id,start_date,end_date,status,version')
        .eq('workspace_id', workspaceId)
        .order('start_date', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as unknown[]).map((row) => {
        const item = row as Record<string, unknown>;
        return {
          id: String(item.id),
          startDate: String(item.start_date),
          endDate: String(item.end_date),
          status: item.status as Period['status'],
          version: Number(item.version),
        };
      });
    },
    async define(workspaceId: string, input: { startDate: string; endDate: string }) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('define_period', {
        p_request: {
          workspace_id: workspaceId,
          start_date: input.startDate,
          end_date: input.endDate,
        },
      });
      if (error) throw error;
    },
    async deleteFuture(workspaceId: string, periodId: string) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const getCurrentVersions = async () => {
        const [workspaceResult, periodResult] = await Promise.all([
          client.from('v_my_workspaces').select('workspace_version').eq('workspace_id', workspaceId).maybeSingle(),
          client.from('v_periods').select('version').eq('workspace_id', workspaceId).eq('id', periodId).maybeSingle(),
        ]);
        if (workspaceResult.error) throw workspaceResult.error;
        if (periodResult.error) throw periodResult.error;
        if (!workspaceResult.data || !periodResult.data) throw new Error('Periode tidak ditemukan. Muat ulang lalu coba lagi.');
        return {
          workspaceVersion: Number(workspaceResult.data.workspace_version),
          periodVersion: Number(periodResult.data.version),
        };
      };
      const remove = async (versions: { workspaceVersion: number; periodVersion: number }) => client.rpc('delete_future_period', {
        p_request: {
          workspace_id: workspaceId,
          period_id: periodId,
          period_version: versions.periodVersion,
          workspace_version: versions.workspaceVersion,
        },
      });
      let result = await remove(await getCurrentVersions());
      if (result.error?.message.includes('STALE_VERSION')) result = await remove(await getCurrentVersions());
      if (result.error) throw result.error;
    },
  };
}
