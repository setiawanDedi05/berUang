export function LoadingState({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex w-full flex-col gap-3">
      <span className="sr-only">{label}</span>
      <div className="h-5 w-1/3 animate-pulse rounded-lg bg-[var(--soft)]" />
      <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--soft)]" />
      <div className="h-24 w-full animate-pulse rounded-xl bg-[var(--soft)]" />
    </div>
  );
}
