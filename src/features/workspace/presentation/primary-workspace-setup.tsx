'use client';

import { useState, type FormEvent } from 'react';
import { Button, Card, Input } from '@/shared';

export function PrimaryWorkspaceSetup({ onCreate, onJoinOnly }: { onCreate: (name: string) => Promise<void>; onJoinOnly: () => void }) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedName = name.trim();
    if (!normalizedName || normalizedName.length > 120 || saving) return;

    setSaving(true);
    setError(null);
    try {
      await onCreate(normalizedName);
    } catch {
      setError('Workspace belum berhasil disiapkan. Periksa koneksi lalu coba lagi.');
      setSaving(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4 py-8">
      <Card className="w-full max-w-[480px]">
        <div className="mb-5 flex flex-col gap-2">
          <p className="text-sm font-medium text-[var(--sub)]">Langkah pertama</p>
          <h1 className="text-2xl font-semibold text-[var(--ink)]">Beri nama ruang keuangan</h1>
          <p className="text-sm text-[var(--sub)]">
            Nama ini akan membantu Anda mengenali workspace. Anda bisa mengubahnya nanti di pengaturan.
          </p>
        </div>

        <form className="flex flex-col gap-4" onSubmit={(event) => void handleSubmit(event)}>
          <Input
            autoFocus
            autoComplete="organization"
            label="Nama workspace"
            placeholder="Contoh: Keuangan Keluarga"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            required
            disabled={saving}
          />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <Button
            type="submit"
            fullWidth
            disabled={saving || !name.trim() || name.trim().length > 120}
          >
            {saving ? 'Menyiapkan workspace…' : 'Lanjutkan'}
          </Button>
          <Button type="button" variant="secondary" fullWidth disabled={saving} onClick={onJoinOnly}>
            Saya akan bergabung ke workspace orang lain
          </Button>
        </form>
      </Card>
    </main>
  );
}

export function JoinOnlyWorkspaceState({ onRefresh, onCreateWorkspace }: { onRefresh: () => Promise<void>; onCreateWorkspace: () => void }) {
  const [refreshing, setRefreshing] = useState(false);

  const refreshInvites = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4 py-8">
      <Card className="w-full max-w-[480px]">
        <div className="mb-5 flex flex-col gap-2">
          <h1 className="text-2xl font-semibold text-[var(--ink)]">Workspace bersama</h1>
          <p className="text-sm text-[var(--sub)]">
            Anda bisa menggunakan berUang setelah menerima undangan. Minta owner workspace mengundang email akun ini; undangannya akan muncul di sini.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <Button type="button" fullWidth disabled={refreshing} onClick={() => void refreshInvites()}>
            {refreshing ? 'Memeriksa undangan…' : 'Periksa undangan'}
          </Button>
          <Button type="button" variant="secondary" fullWidth onClick={onCreateWorkspace}>
            Buat workspace sendiri
          </Button>
        </div>
      </Card>
    </main>
  );
}
