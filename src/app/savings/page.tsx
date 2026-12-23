'use client';

import { AppShell, Card, LoadingState } from '@/shared';
import { RequireAuth, useAuth } from '@/features/auth';
import { SavingsView } from '@/features/savings';
import { useWorkspace } from '@/features/workspace';

export default function SavingsPage() {
  const { profile, session } = useAuth();
  const { active, loading } = useWorkspace();

  return (
    <RequireAuth>
      <AppShell title="Tabungan" userLabel={profile?.displayName ?? session?.user.email ?? 'Pengguna'}>
        <div className="mx-auto flex max-w-[720px] flex-col gap-4">
          {loading ? <LoadingState label="Memuat workspace..." /> : null}
          {!loading && !active ? (
            <Card>
              <h2 className="text-lg font-semibold">Pilih workspace terlebih dahulu</h2>
              <p className="mt-2 text-sm text-muted-foreground">Pilih workspace untuk melihat target tabungan.</p>
            </Card>
          ) : null}
          {active ? <SavingsView workspaceId={active.id} archivedAt={active.archivedAt} /> : null}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
