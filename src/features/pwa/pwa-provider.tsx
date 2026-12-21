'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaContextValue {
  online: boolean;
  installed: boolean;
  installAvailable: boolean;
  updateReady: boolean;
  error: string | null;
  install: () => Promise<void>;
  applyUpdate: () => void;
}

const PwaContext = createContext<PwaContextValue | null>(null);

export function PwaProvider({ children }: { children: ReactNode }) {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const updating = useRef(false);

  useEffect(() => {
    let reloaded = false;
    const hadController = Boolean(navigator.serviceWorker?.controller);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const onOffline = () => setOnline(false);
    const onOnline = () => setOnline(true);
    const onControllerChange = () => {
      if (!hadController || !updating.current || reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    setOnline(navigator.onLine);
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);
    setInstalled(window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));

    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
      void navigator.serviceWorker.register('/sw.js', { scope: '/' })
        .then((nextRegistration) => {
          setRegistration(nextRegistration);
          setUpdateReady(Boolean(nextRegistration.waiting));
          nextRegistration.addEventListener('updatefound', () => {
            const worker = nextRegistration.installing;
            worker?.addEventListener('statechange', () => {
              if (worker.state === 'installed' && navigator.serviceWorker.controller) setUpdateReady(true);
            });
          });
          void nextRegistration.update().catch(() => undefined);
        })
        .catch(() => setError('PWA belum dapat disiapkan di browser ini.'));
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const install = useCallback(async () => {
    if (!installPrompt) return;
    setError(null);
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
    } catch {
      setError('Instalasi belum berhasil. Coba lagi dari menu browser.');
    }
  }, [installPrompt]);

  const applyUpdate = useCallback(() => {
    if (!registration?.waiting) return;
    updating.current = true;
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  }, [registration]);

  const value = useMemo<PwaContextValue>(() => ({
    online,
    installed,
    installAvailable: Boolean(installPrompt),
    updateReady,
    error,
    install,
    applyUpdate,
  }), [applyUpdate, error, install, installPrompt, installed, online, updateReady]);

  return (
    <PwaContext.Provider value={value}>
      {!online ? (
        <div role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          Anda sedang offline. Transaksi keuangan hanya dapat dikirim setelah koneksi pulih.
        </div>
      ) : null}
      {children}
    </PwaContext.Provider>
  );
}

export function usePwa(): PwaContextValue {
  const value = useContext(PwaContext);
  if (!value) throw new Error('usePwa must be used inside PwaProvider');
  return value;
}
