'use client';
import { useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Card, AppShell, Button } from '@/shared';
import { RequireAuth } from '@/features/auth';
import { useWorkspace } from './workspace-context';

export function JoinView() {
  const params = useSearchParams();
  const router = useRouter();
  const { previewInvite, acceptInvite } = useWorkspace();
  const token = params.get('token') ?? '';
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  useEffect(() => {
    if (!token) {
      setError('Undangan tidak tersedia.');
      return;
    }
    void previewInvite(token)
      .then(setName)
      .catch(() => setError('Undangan tidak tersedia atau sudah kedaluwarsa.'));
  }, [previewInvite, token]);
  return (
    <RequireAuth>
      <AppShell title="Gabung workspace">
        <Card className="mx-auto max-w-[520px] ">
          <h2 className="text-[20px] font-semibold">Gabung workspace</h2>
          {error ? (
            <p role="alert" className="mt-4 text-destructive">
              {error}
            </p>
          ) : name ? (
            <>
              <p className="mt-4 text-[14px] text-[var(--sub)]">Anda diundang ke:</p>
              <p className="mt-1 text-[18px] font-semibold">{name}</p>
              <Button
                type="button"
                disabled={joining}
                fullWidth
                className="mt-6"
                onClick={() => {
                  setJoining(true);
                  void acceptInvite(token)
                    .then(() => router.replace('/onboarding/'))
                    .catch(() => {
                      setError('Undangan tidak tersedia atau sudah dipakai.');
                      setJoining(false);
                    });
                }}
              >
                {joining ? 'Bergabung...' : 'Gabung workspace'}
              </Button>
            </>
          ) : (
            <p role="status" className="mt-4">
              Memeriksa undangan...
            </p>
          )}
        </Card>
      </AppShell>
    </RequireAuth>
  );
}
