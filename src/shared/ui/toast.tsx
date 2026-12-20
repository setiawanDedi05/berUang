'use client';

import { cn } from '../lib/utils';

export function Toast({
  message,
  tone = 'error',
}: {
  message: string;
  tone?: 'error' | 'success';
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={cn(
        'toast-enter fixed right-4 top-20 z-[70] rounded-[10px] px-3 py-2 text-[12px] font-medium text-white shadow-md lg:top-24',
        tone === 'error' ? 'bg-red-600' : 'bg-emerald-600',
      )}
    >
      {message}
    </div>
  );
}
