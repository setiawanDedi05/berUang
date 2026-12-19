import Link from 'next/link';
import { Wordmark } from '@/shared';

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
        className="inline-flex min-h-[48px] items-center justify-center rounded-[12px] bg-[var(--ink)] px-5 text-[14px] font-medium text-[var(--paper)] hover:opacity-90"
      >
        Kembali ke beranda
      </Link>
    </main>
  );
}
