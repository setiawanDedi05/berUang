import Link from 'next/link';
import { buttonVariants, Wordmark } from '@/shared';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[var(--bg)] p-6 text-center text-[var(--ink)]">
      <Wordmark size="lg" />
      <h1 className="text-[20px] font-semibold">Halaman tidak ditemukan</h1>
      <p className="max-w-[360px] text-[14px] text-[var(--sub)]">
        Alamat yang Anda buka tidak tersedia.
      </p>
      <Link
        href="/"
        className={buttonVariants({ variant: 'primary', size: 'default', className: '' })}
      >
        Kembali ke beranda
      </Link>
    </main>
  );
}
