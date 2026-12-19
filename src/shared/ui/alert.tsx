import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';

export type AlertTone = 'info' | 'success' | 'error';

interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
}

const TONE_STYLES: Record<AlertTone, string> = {
  info: 'border-[var(--line)] bg-[var(--soft)] text-[var(--ink)]',
  success: 'border-[var(--ok)] bg-[var(--paper)] text-[var(--ok)]',
  error: 'border-[var(--err)] bg-[var(--paper)] text-[var(--err)]',
};

export function Alert({ tone = 'info', title, children }: AlertProps) {
  const Icon = tone === 'error' ? AlertCircle : tone === 'success' ? CheckCircle2 : Info;
  const role = tone === 'error' ? 'alert' : 'status';

  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-[12px] border p-3.5 text-[14px] ${TONE_STYLES[tone]}`}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="text-[var(--ink)]">{children}</div>
      </div>
    </div>
  );
}
