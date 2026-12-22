'use client';

import { AppShell, Card } from '@/shared';
import { RequireAuth } from '@/features/auth';

export function JoinView() {
  return (
    <RequireAuth>
      <AppShell title="Undangan workspace">
        <Card className="mx-auto max-w-[520px]">
          <h2 className="text-[20px] font-semibold">Undangan workspace</h2>
          <p className="mt-3 text-sm text-muted-foreground">Undangan berUang sekarang dikirim ke alamat email tertentu. Setelah masuk dengan Google memakai alamat email yang menerima undangan, konfirmasi bergabung akan muncul di aplikasi.</p>
        </Card>
      </AppShell>
    </RequireAuth>
  );
}
