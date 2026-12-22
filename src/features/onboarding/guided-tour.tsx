'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/shared';

export type GuideTourKey = 'home' | 'budget' | 'expense' | 'income' | 'reports' | 'account';

interface GuideStep {
  target: string;
  title: string;
  description: string;
}

export const GUIDE_TOURS: Record<GuideTourKey, readonly GuideStep[]> = {
  home: [
    { target: 'summary', title: 'Ringkasan keuangan', description: 'Saldo dan arus kas mengikuti periode aktif. Gunakan tombol mata untuk menyamarkan nominal.' },
    { target: 'catat', title: 'Catat transaksi', description: 'Pilih Catat untuk menambahkan pemasukan atau pengeluaran.' },
    { target: 'budget', title: 'Atur budget', description: 'Bagi dana ke kebutuhan dan pantau sisa atau defisit budget.' },
  ],
  budget: [
    { target: 'budget-period', title: 'Pilih periode', description: 'Pilih periode yang ingin dilihat atau disiapkan alokasinya.' },
    { target: 'budget-summary', title: 'Cek dana dan budget', description: 'Lihat dana tersedia, dana yang belum dialokasikan, serta budget dan saldonya.' },
    { target: 'budget-actions', title: 'Kelola alokasi', description: 'Tambah budget, alokasikan dana, atau transfer antar-budget sesuai hak akses.' },
  ],
  expense: [
    { target: 'transaction-account', title: 'Pilih dompet', description: 'Pilih dompet yang membayar transaksi ini.' },
    { target: 'transaction-amount', title: 'Masukkan nominal', description: 'Isi total pengeluaran. Saldo dompet berkurang setelah transaksi berhasil disimpan.' },
    { target: 'transaction-budget', title: 'Bagi ke budget', description: 'Pilih budget untuk tiap bagian. Jumlah seluruh bagian harus sama dengan nominal transaksi.' },
    { target: 'transaction-save', title: 'Simpan transaksi', description: 'Periksa kembali isian, lalu simpan. Draf offline tidak mengubah saldo sebelum dikirim.' },
  ],
  income: [
    { target: 'transaction-account', title: 'Pilih dompet penerima', description: 'Pilih dompet tempat pemasukan dicatat.' },
    { target: 'transaction-amount', title: 'Masukkan nominal', description: 'Isi jumlah uang yang masuk ke dompet.' },
    { target: 'transaction-save', title: 'Simpan pemasukan', description: 'Periksa tanggal dan isian, lalu simpan pemasukan.' },
  ],
  reports: [
    { target: 'reports-filter', title: 'Atur filter laporan', description: 'Pilih periode dan opsional budget untuk menyaring histori transaksi.' },
    { target: 'reports-history', title: 'Buka detail transaksi', description: 'Pilih baris untuk melihat catatan dan pembagian transaksi.' },
  ],
  account: [
    { target: 'account-profile', title: 'Profil akun', description: 'Periksa nama dan email yang terhubung dengan akun berUang.' },
    { target: 'account-workspace', title: 'Ruang keuangan', description: 'Pilih ruang aktif dan buka pengaturan anggota atau periode.' },
    { target: 'account-theme', title: 'Atur tampilan', description: 'Pilih tema terang, gelap, atau ikuti pengaturan perangkat.' },
  ],
};

interface GuidedTourProps {
  page: GuideTourKey;
  userId: string;
  ready: boolean;
}

interface TargetPosition {
  top: number;
  left: number;
  width: number;
  height: number;
}

function getTourStorageKey(userId: string, page: GuideTourKey): string {
  if (page === 'home') return `beruang:home-tour:${userId}`;
  return `beruang:guide-tour:${userId}:${page}`;
}

function getVisibleTarget(target: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`);
  return Array.from(candidates).find((candidate) => candidate.getClientRects().length > 0) ?? null;
}

export function GuidedTour({ page, userId, ready }: GuidedTourProps) {
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [targetPosition, setTargetPosition] = useState<TargetPosition | null>(null);
  const steps = GUIDE_TOURS[page];

  const closeTour = useCallback(() => {
    try {
      window.localStorage.setItem(getTourStorageKey(userId, page), 'seen');
    } catch {
      // Keep the tour usable when browser storage is unavailable.
    }
    setStepIndex(null);
    setTargetPosition(null);
  }, [page, userId]);

  useEffect(() => {
    if (!ready || !userId) return;

    const openPageTour = (event: Event) => {
      if ((event as CustomEvent<GuideTourKey>).detail !== page) return;
      setTargetPosition(null);
      setStepIndex(0);
    };
    window.addEventListener('beruang:open-page-guide', openPageTour);
    const removeOpenPageTourListener = () => window.removeEventListener('beruang:open-page-guide', openPageTour);

    const url = new URL(window.location.href);
    const requestedFromSettings = url.searchParams.get('panduan') === page;
    if (requestedFromSettings) {
      url.searchParams.delete('panduan');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      setStepIndex(0);
      return removeOpenPageTourListener;
    }

    try {
      if (!window.localStorage.getItem(getTourStorageKey(userId, page))) setStepIndex(0);
    } catch {
      setStepIndex(0);
    }
    return removeOpenPageTourListener;
  }, [page, ready, userId]);

  useEffect(() => {
    if (stepIndex === null) return;

    const step = steps[stepIndex];
    if (!step) return;
    const target = getVisibleTarget(step.target);
    if (!target) {
      closeTour();
      return;
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'center', behavior: prefersReducedMotion ? 'auto' : 'smooth' });

    const updatePosition = () => {
      const rect = target.getBoundingClientRect();
      setTargetPosition({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    };
    updatePosition();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeTour();
    };
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeTour, stepIndex, steps]);

  if (stepIndex === null || !targetPosition) return null;

  const step = steps[stepIndex];
  if (!step) return null;
  const cardWidth = Math.min(340, window.innerWidth - 32);
  const cardHeight = 176;
  const top = targetPosition.top + targetPosition.height + cardHeight + 24 < window.innerHeight
    ? targetPosition.top + targetPosition.height + 12
    : Math.max(16, targetPosition.top - cardHeight - 12);
  const left = Math.max(
    16,
    Math.min(window.innerWidth - cardWidth - 16, targetPosition.left + targetPosition.width / 2 - cardWidth / 2),
  );

  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 h-full w-full"
        viewBox={`0 0 ${window.innerWidth} ${window.innerHeight}`}
        preserveAspectRatio="none"
      >
        <defs>
          <mask id={`guide-mask-${page}`} maskUnits="userSpaceOnUse">
            <rect width={window.innerWidth} height={window.innerHeight} fill="white" />
            <rect
              x={targetPosition.left - 4}
              y={targetPosition.top - 4}
              width={targetPosition.width + 8}
              height={targetPosition.height + 8}
              rx="14"
              fill="black"
            />
          </mask>
        </defs>
        <rect
          width={window.innerWidth}
          height={window.innerHeight}
          fill="rgba(0, 0, 0, 0.58)"
          mask={`url(#guide-mask-${page})`}
          className="guide-tour-overlay-enter"
        />
        <rect
          x={targetPosition.left - 4}
          y={targetPosition.top - 4}
          width={targetPosition.width + 8}
          height={targetPosition.height + 8}
          rx="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          pathLength="100"
          className="guide-tour-highlight-draw"
        />
      </svg>
      <section
        key={`${page}-${stepIndex}`}
        role="dialog"
        aria-label="Panduan penggunaan berUang"
        aria-live="polite"
        data-tour-step={stepIndex + 1}
        className="guide-tour-card-enter fixed z-50 w-[min(340px,calc(100vw-32px))] rounded-2xl border bg-background p-4 text-foreground shadow-xl"
        style={{ top, left }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">{step.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">{stepIndex + 1} dari {steps.length}</span>
        </div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Langkah ${stepIndex + 1} dari ${steps.length}`} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={stepIndex + 1}>
          <div className="guide-tour-progress h-full rounded-full bg-primary" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} />
        </div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={closeTour}>Lewati</Button>
          <div className="flex gap-2">
            {stepIndex > 0 ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => setStepIndex(stepIndex - 1)}>
                Kembali
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (stepIndex === steps.length - 1) closeTour();
                else setStepIndex(stepIndex + 1);
              }}
            >
              {stepIndex === steps.length - 1 ? 'Selesai' : 'Lanjut'}
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
