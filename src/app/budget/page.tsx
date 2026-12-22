'use client';

import { useEffect, useRef, useState } from 'react';
import { AppShell, Card, formatDisplayDateRange, LoadingState, Select } from '@/shared';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { BudgetSection } from '@/features/budget';
import { GuidedTour } from '@/features/onboarding';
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
  const [periodId, setPeriodId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    if (!active) {
      setPeriods([]);
      setPeriodId('');
      return;
    }
    setLoading(true);
    setError(null);
    setPeriods([]);
    setPeriodId('');
    void createPeriodService(getSupabaseBrowserClient)
      .list(active.id)
      .then((rows) => {
        if (requestId !== requestSequence.current) return;
        setPeriods(rows);
        const today = localDateInTimezone(active.timezone);
        const current = rows.find((period) => period.status === 'open' && period.startDate <= today && period.endDate >= today);
        const upcoming = rows
          .filter((period) => period.status === 'open' && period.startDate > today)
          .sort((left, right) => left.startDate.localeCompare(right.startDate))[0];
        const fallback = rows.find((period) => period.status === 'open');
        setPeriodId((selected) => rows.some((period) => period.id === selected) ? selected : current?.id ?? upcoming?.id ?? fallback?.id ?? '');
      })
      .catch(() => { if (requestId === requestSequence.current) setError('Periode workspace gagal dimuat.'); })
      .finally(() => { if (requestId === requestSequence.current) setLoading(false); });
  }, [active]);

  const today = active ? localDateInTimezone(active.timezone) : null;
  const selectedPeriod = periods.find((period) => period.id === periodId);
  const periodOptions = [...periods]
    .sort((left, right) => right.startDate.localeCompare(left.startDate))
    .map((period) => ({
      value: period.id,
      label: `${formatDisplayDateRange(period.startDate, period.endDate)}${period.status === 'closed' ? ' · Selesai' : ''}`,
    }));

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
          {!loading && !error && active && !selectedPeriod ? (
            <Card>
              <h2 className="text-lg font-semibold">Belum ada periode</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Atur periode terlebih dahulu sebelum mengelola budget.
              </p>
            </Card>
          ) : null}
          {active && selectedPeriod ? (
            <Card data-tour="budget-period">
              <Select label="Periode budget" value={selectedPeriod.id} onValueChange={setPeriodId} options={periodOptions} />
              {today && selectedPeriod.startDate > today ? (
                <p className="mt-2 text-xs text-muted-foreground">Alokasi disiapkan untuk periode mendatang dan belum mengubah saldo periode aktif.</p>
              ) : null}
            </Card>
          ) : null}
          {active && selectedPeriod ? (
            <BudgetSection
              workspaceId={active.id}
              periodId={selectedPeriod.id}
              archivedAt={active.archivedAt}
              readOnly={Boolean(today && (selectedPeriod.status === 'closed' || selectedPeriod.endDate < today))}
            />
          ) : null}
          {session?.user.id ? (
            <GuidedTour
              page="budget"
              userId={session.user.id}
              ready={Boolean(active && selectedPeriod && !loading && !error)}
            />
          ) : null}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
