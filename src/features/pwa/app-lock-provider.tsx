'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Input } from '@/shared';

interface PinRecord {
  version: 1;
  salt: string;
  hash: string;
  encryptionSalt?: string;
}

interface AppLockContextValue {
  ready: boolean;
  configured: boolean;
  locked: boolean;
  offlineEncryptionKey: CryptoKey | null;
  lock: () => void;
  configure: (pin: string) => Promise<void>;
  unlock: (pin: string) => Promise<boolean>;
}

const AppLockContext = createContext<AppLockContextValue | null>(null);
const STORAGE_PREFIX = 'beruang:app-lock:';
const ITERATIONS = 210_000;
const BACKGROUND_LOCK_DELAY_MS = 5 * 60_000;

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

async function deriveHash(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBuffer, iterations: ITERATIONS }, material, 256);
  return new Uint8Array(bits);
}

function readRecord(userId: string): PinRecord | null {
  const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
  if (!raw) return null;
  const value = JSON.parse(raw) as Partial<PinRecord>;
  if (value.version !== 1 || typeof value.salt !== 'string' || typeof value.hash !== 'string') {
    throw new Error('Konfigurasi PIN lokal rusak. Keluar lalu masuk kembali untuk menghapusnya.');
  }
  return { version: 1, salt: value.salt, hash: value.hash, encryptionSalt: typeof value.encryptionSalt === 'string' ? value.encryptionSalt : undefined };
}

async function deriveOfflineKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBuffer, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function AppLockProvider({ userId, onReset, children }: { userId: string | null; onReset: () => Promise<void>; children: ReactNode }) {
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [record, setRecord] = useState<PinRecord | null>(null);
  const [locked, setLocked] = useState(false);
  const [offlineEncryptionKey, setOfflineEncryptionKey] = useState<CryptoKey | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);
  const backgroundSinceRef = useRef<number | null>(null);
  const backgroundLockTimerRef = useRef<number | null>(null);
  const ready = !userId || loadedUserId === userId;

  useEffect(() => {
    if (!userId) {
      setLoadedUserId(null);
      setRecord(null);
      setLocked(false);
      setOfflineEncryptionKey(null);
      setLockError(null);
      return;
    }
    setOfflineEncryptionKey(null);
    try {
      const saved = readRecord(userId);
      setRecord(saved);
      setLocked(Boolean(saved));
      setLockError(null);
    } catch (cause) {
      setRecord({ version: 1, salt: '', hash: '' });
      setLocked(true);
      setLockError(cause instanceof Error ? cause.message : 'Kunci lokal tidak dapat dibaca.');
    }
    setLoadedUserId(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId || !record) return;
    const lockNow = () => {
      setLocked(true);
      setOfflineEncryptionKey(null);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (backgroundSinceRef.current !== null) return;
        backgroundSinceRef.current = Date.now();
        backgroundLockTimerRef.current = window.setTimeout(() => {
          if (document.visibilityState === 'hidden') lockNow();
        }, BACKGROUND_LOCK_DELAY_MS);
        return;
      }

      const backgroundSince = backgroundSinceRef.current;
      if (backgroundSince === null) return;
      backgroundSinceRef.current = null;
      if (backgroundLockTimerRef.current !== null) window.clearTimeout(backgroundLockTimerRef.current);
      backgroundLockTimerRef.current = null;
      if (Date.now() - backgroundSince >= BACKGROUND_LOCK_DELAY_MS) lockNow();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (backgroundLockTimerRef.current !== null) window.clearTimeout(backgroundLockTimerRef.current);
      backgroundLockTimerRef.current = null;
      backgroundSinceRef.current = null;
    };
  }, [record, userId]);

  const lock = useCallback(() => {
    if (record) {
      setLocked(true);
      setOfflineEncryptionKey(null);
    }
  }, [record]);

  const configure = useCallback(async (pin: string) => {
    if (!userId || !/^\d{6}$/.test(pin)) throw new Error('PIN harus terdiri dari 6 angka.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const encryptionSalt = crypto.getRandomValues(new Uint8Array(16));
    const nextRecord: PinRecord = { version: 1, salt: toBase64(salt), hash: toBase64(await deriveHash(pin, salt)), encryptionSalt: toBase64(encryptionSalt) };
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(nextRecord));
    setRecord(nextRecord);
    setLocked(true);
    setOfflineEncryptionKey(null);
    setLockError(null);
  }, [userId]);

  const unlock = useCallback(async (pin: string) => {
    if (!record || !record.salt || !record.hash || !/^\d{6}$/.test(pin)) return false;
    try {
      const actual = await deriveHash(pin, fromBase64(record.salt));
      const expected = fromBase64(record.hash);
      if (actual.length !== expected.length) return false;
      let difference = 0;
      for (let index = 0; index < actual.length; index += 1) difference |= (actual[index] ?? 0) ^ (expected[index] ?? 0);
      if (difference !== 0) return false;
      let encryptionSalt = record.encryptionSalt;
      if (!encryptionSalt) {
        encryptionSalt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
        window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify({ ...record, encryptionSalt } satisfies PinRecord));
        setRecord({ ...record, encryptionSalt });
      }
      const nextKey = await deriveOfflineKey(pin, fromBase64(encryptionSalt));
      setOfflineEncryptionKey(nextKey);
      setLocked(false);
      setLockError(null);
      return true;
    } catch {
      setLockError('PIN lokal tidak dapat diverifikasi. Keluar lalu masuk kembali untuk reset.');
      return false;
    }
  }, [record, userId]);

  const value = useMemo<AppLockContextValue>(() => ({
    ready,
    configured: Boolean(record),
    locked: Boolean(userId && record && locked),
    offlineEncryptionKey: locked ? null : offlineEncryptionKey,
    lock,
    configure,
    unlock,
  }), [configure, lock, locked, offlineEncryptionKey, ready, record, unlock, userId]);

  return (
    <AppLockContext.Provider value={value}>
      <div inert={!ready || value.locked} aria-hidden={!ready || value.locked}>
        {children}
      </div>
      {userId && (!ready || value.locked) ? (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-[var(--bg)] px-4" role="dialog" aria-modal="true" aria-labelledby="app-lock-title">
          <form autoComplete="off" className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-xl" onSubmit={(event) => { event.preventDefault(); const field = event.currentTarget.elements.namedItem('app-pin'); if (field instanceof HTMLInputElement) void unlock(field.value).then((ok) => { if (ok) field.value = ''; }); }}>
            <h1 id="app-lock-title" className="text-xl font-semibold">{ready ? 'Aplikasi terkunci' : 'Memeriksa kunci aplikasi...'}</h1>
            {lockError ? <p className="mt-2 text-sm text-destructive" role="alert">{lockError}</p> : ready ? <p className="mt-2 text-sm text-muted-foreground">Masukkan PIN lokal 6 angka untuk membuka berUang. PIN ini tidak menggantikan login.</p> : null}
            {ready && !lockError ? <div className="mt-4 flex flex-col gap-4"><Input label="PIN aplikasi" name="app-pin" type="text" className="pin-input" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="off" spellCheck={false} required autoFocus /><Button type="submit">Buka aplikasi</Button></div> : null}
            {ready ? <Button className="mt-3 w-full" type="button" variant="ghost" onClick={() => void onReset().catch(() => setLockError('Keluar gagal. Periksa koneksi lalu coba lagi.'))}>Keluar dan reset PIN perangkat ini</Button> : null}
          </form>
        </div>
      ) : null}
    </AppLockContext.Provider>
  );
}

export function useAppLock(): AppLockContextValue {
  const value = useContext(AppLockContext);
  if (!value) throw new Error('useAppLock must be used inside AppLockProvider');
  return value;
}
