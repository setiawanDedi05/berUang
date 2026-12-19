'use client';
import { useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { AppShell } from '@/shared';
import { RequireAuth } from '@/features/auth';
import { useWorkspace } from './workspace-context';

export function JoinView() {
  const params = useSearchParams(); const router = useRouter(); const { previewInvite, acceptInvite } = useWorkspace();
  const token = params.get('token') ?? ''; const [name, setName] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const [joining, setJoining] = useState(false);
  useEffect(() => { if (!token) { setError('Undangan tidak tersedia.'); return; } void previewInvite(token).then(setName).catch(() => setError('Undangan tidak tersedia atau sudah kedaluwarsa.')); }, [previewInvite, token]);
  return <RequireAuth><AppShell title="Gabung workspace"><section className="mx-auto max-w-[520px] rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-6"><h2 className="text-[20px] font-semibold">Gabung workspace</h2>{error ? <p role="alert" className="mt-4 text-red-700">{error}</p> : name ? <><p className="mt-4 text-[14px] text-[var(--sub)]">Anda diundang ke:</p><p className="mt-1 text-[18px] font-semibold">{name}</p><button type="button" disabled={joining} className="mt-6 min-h-[48px] w-full rounded-[12px] bg-[var(--ink)] text-[14px] font-medium text-[var(--paper)] disabled:opacity-50" onClick={() => { setJoining(true); void acceptInvite(token).then(() => router.replace('/onboarding/')).catch(() => { setError('Undangan tidak tersedia atau sudah dipakai.'); setJoining(false); }); }}>{joining ? 'Bergabung...' : 'Gabung workspace'}</button></> : <p role="status" className="mt-4">Memeriksa undangan...</p>}</section></AppShell></RequireAuth>;
}
