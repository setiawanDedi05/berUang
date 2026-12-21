'use client';

import { Download, RefreshCw, Smartphone } from 'lucide-react';
import { Button, Card } from '@/shared';
import { usePwa } from './pwa-provider';

export function PwaControls() {
  const { installed, installAvailable, updateReady, error, install, applyUpdate } = usePwa();

  return (
    <Card aria-labelledby="pwa-heading">
      <div className="flex items-start gap-3">
        <Smartphone className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="pwa-heading" className="text-lg font-semibold">Aplikasi berUang</h2>
          {installed ? (
            <p className="mt-1 text-sm text-muted-foreground">berUang sudah terpasang di perangkat ini.</p>
          ) : installAvailable ? (
            <>
              <p className="mt-1 text-sm text-muted-foreground">Pasang berUang agar mudah dibuka dari layar utama.</p>
              <Button className="mt-3" type="button" onClick={() => void install()}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Pasang aplikasi
              </Button>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">Gunakan menu browser “Tambahkan ke layar utama” untuk memasang berUang.</p>
          )}
          {updateReady ? (
            <div className="mt-3">
              <p className="text-sm text-muted-foreground">Pembaruan aplikasi siap dipakai.</p>
              <Button className="mt-2" type="button" size="sm" variant="secondary" onClick={applyUpdate}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />Muat pembaruan
              </Button>
            </div>
          ) : null}
          {error ? <p className="mt-2 text-sm text-destructive" role="status">{error}</p> : null}
        </div>
      </div>
    </Card>
  );
}
