'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/shared';

const TOUR_STEPS = [
  {
    target: 'summary',
    title: 'Ringkasan keuangan',
    description: 'Saldo dan arus kas mengikuti periode aktif. Gunakan tombol mata untuk menyamarkan nominal.',
  },
  {
    target: 'catat',
    title: 'Catat transaksi',
    description: 'Pilih Catat untuk menambahkan pemasukan atau pengeluaran.',
  },
  {
    target: 'budget',
    title: 'Atur budget',
    description: 'Bagi dana ke kebutuhan dan pantau sisa atau defisit budget.',
  },
] as const;

interface GuidedTourProps {
  userId: string;
  ready: boolean;
}

interface TargetPosition {
  top: number;
  left: number;
  width: number;
  height: number;
}

function getTourStorageKey(userId: string): string {
  return `beruang:home-tour:${userId}`;
}

function getVisibleTarget(target: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`);
  return Array.from(candidates).find((candidate) => candidate.getClientRects().length > 0) ?? null;
}

export function GuidedTour({ userId, ready }: GuidedTourProps) {
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [targetPosition, setTargetPosition] = useState<TargetPosition | null>(null);

  const closeTour = useCallback(() => {
    try {
      window.localStorage.setItem(getTourStorageKey(userId), 'seen');
    } catch {
      // Keep the tour usable when browser storage is unavailable.
    }
    setStepIndex(null);
    setTargetPosition(null);
  }, [userId]);

  useEffect(() => {
    if (!ready || !userId) return;

    const url = new URL(window.location.href);
    const requestedFromSettings = url.searchParams.get('panduan') === '1';
    if (requestedFromSettings) {
      url.searchParams.delete('panduan');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      setStepIndex(0);
      return;
    }

    try {
      if (!window.localStorage.getItem(getTourStorageKey(userId))) setStepIndex(0);
    } catch {
      setStepIndex(0);
    }
  }, [ready, userId]);

  useEffect(() => {
    if (stepIndex === null) return;

    const step = TOUR_STEPS[stepIndex];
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
  }, [closeTour, stepIndex]);

  if (stepIndex === null || !targetPosition) return null;

  const step = TOUR_STEPS[stepIndex];
  if (!step) return null;
  const cardWidth = Math.min(340, window.innerWidth - 32);
  const cardHeight = 172;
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
          <mask id="guided-tour-mask" maskUnits="userSpaceOnUse">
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
          mask="url(#guided-tour-mask)"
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
        />
      </svg>
      <section
        role="dialog"
        aria-label="Panduan penggunaan berUang"
        aria-live="polite"
        className="fixed z-50 w-[min(340px,calc(100vw-32px))] rounded-2xl border bg-background p-4 text-foreground shadow-xl"
        style={{ top, left }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">{step.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">{stepIndex + 1} dari {TOUR_STEPS.length}</span>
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
                if (stepIndex === TOUR_STEPS.length - 1) closeTour();
                else setStepIndex(stepIndex + 1);
              }}
            >
              {stepIndex === TOUR_STEPS.length - 1 ? 'Selesai' : 'Lanjut'}
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
