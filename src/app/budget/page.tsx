'use client';

import { useEffect, useState } from 'react';
import { AppShell, Card, LoadingState } from '@/shared';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { BudgetSection } from '@/features/budget';
import { createPeriodService, type Period } from '@/features/period';
import { useWorkspace } from '@/features/workspace';

function localDateInTimezone(timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default function BudgetPage() {
  const { profile, session } = useAuth();
  const { active } = useWorkspace();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) {
      setPeriods([]);
      return;
    }
    setLoading(true);
    setError(null);
    void createPeriodService(getSupabaseBrowserClient)
      .list(active.id)
      .then(setPeriods)
      .catch(() => setError('Periode workspace gagal dimuat.'))
      .finally(() => setLoading(false));
  }, [active]);

  const today = active ? localDateInTimezone(active.timezone) : null;
  const activePeriod = periods.find(
    (period) =>
      period.status === 'open' &&
      today &&
      period.startDate <= today &&
      period.endDate >= today,
  );

  return (
    <RequireAuth>
      <AppShell
        title="Budget"
        userLabel={profile?.displayName ?? session?.user.email ?? 'Pengguna'}
      >
        <div className="mx-auto flex max-w-[720px] flex-col gap-6">
          {loading ? <LoadingState label="Memuat periode budget..." /> : null}
          {error ? (
            <Card>
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            </Card>
          ) : null}
          {!loading && !error && !active ? (
            <Card>
              <h2 className="text-lg font-semibold">Pilih workspace terlebih dahulu</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Pilih workspace dari halaman beranda untuk mengelola budget.
              </p>
            </Card>
          ) : null}
          {!loading && !error && active && !activePeriod ? (
            <Card>
              <h2 className="text-lg font-semibold">Belum ada periode aktif</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Atur periode aktif terlebih dahulu sebelum mengelola budget.
              </p>
            </Card>
          ) : null}
          {active && activePeriod ? (
            <BudgetSection
              workspaceId={active.id}
              periodId={activePeriod.id}
              archivedAt={active.archivedAt}
            />
          ) : null}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
