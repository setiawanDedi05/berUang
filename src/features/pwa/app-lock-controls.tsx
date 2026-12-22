'use client';

import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { Button, Card, Dialog, Input } from '@/shared';
import { useAppLock } from './app-lock-provider';

export function AppLockControls() {
  const { configured, lock, configure } = useAppLock();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function savePin() {
    if (pin.length !== 6 || !/^\d{6}$/.test(pin)) {
      setError('PIN harus terdiri dari 6 angka.');
      return;
    }
    if (pin !== confirmation) {
      setError('Konfirmasi PIN belum sama.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await configure(pin);
      setPin('');
      setConfirmation('');
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'PIN gagal disimpan di perangkat ini.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card aria-labelledby="app-lock-heading">
        <div className="flex items-start gap-3">
          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <h2 id="app-lock-heading" className="text-lg font-semibold">Kunci aplikasi</h2>
            <p className="mt-1 text-sm text-muted-foreground">PIN 6 angka melindungi kunci enkripsi draf offline di perangkat ini. Aplikasi terkunci setelah 5 menit di background. PIN tidak menggantikan login.</p>
            {configured ? <Button className="mt-3" type="button" variant="secondary" onClick={lock}>Kunci aplikasi sekarang</Button> : <Button className="mt-3" type="button" onClick={() => { setOpen(true); setError(null); }}>Aktifkan PIN aplikasi</Button>}
            {configured ? <p className="mt-2 text-xs text-muted-foreground">Untuk reset PIN, keluar dari akun di perangkat ini.</p> : null}
          </div>
        </div>
      </Card>

      <Dialog open={open} onClose={() => { if (!saving) setOpen(false); }} title="Aktifkan kunci aplikasi">
        <p className="text-sm text-muted-foreground">Buat PIN 6 angka. PIN hanya dipakai di perangkat untuk membuka kunci draf offline terenkripsi dan tidak dikirim ke server.</p>
        <div className="mt-4 flex flex-col gap-3">
          <Input label="PIN baru" type="text" className="pin-input" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="off" spellCheck={false} value={pin} onChange={(event) => setPin(event.target.value.replace(/[^0-9]/g, ''))} />
          <Input label="Ulangi PIN" type="text" className="pin-input" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="off" spellCheck={false} value={confirmation} onChange={(event) => setConfirmation(event.target.value.replace(/[^0-9]/g, ''))} />
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          <div className="mt-2 flex justify-end gap-2"><Button type="button" variant="secondary" disabled={saving} onClick={() => setOpen(false)}>Batal</Button><Button type="button" disabled={saving || pin.length !== 6 || confirmation.length !== 6} onClick={() => void savePin()}>{saving ? 'Menyimpan...' : 'Aktifkan PIN'}</Button></div>
        </div>
      </Dialog>
    </>
  );
}
