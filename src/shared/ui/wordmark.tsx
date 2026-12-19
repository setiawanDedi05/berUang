export function Wordmark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizeClass =
    size === 'lg' ? 'text-[24px]' : size === 'sm' ? 'text-[18px]' : 'text-[20px]';

  return (
    <span
      className={`inline-flex items-baseline font-semibold tracking-tight text-[var(--ink)] select-none ${sizeClass}`}
      aria-label="berUang"
    >
      <span className="font-medium">ber</span>
      <span className="font-bold">Uang</span>
    </span>
  );
}
