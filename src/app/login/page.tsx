import { Suspense } from 'react';
import { LoginView, RedirectIfAuthenticated } from '@/features/auth';

export default function LoginPage() {
  return (
    <RedirectIfAuthenticated>
      <Suspense fallback={null}>
        <LoginView />
      </Suspense>
    </RedirectIfAuthenticated>
  );
}
