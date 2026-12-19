import { Suspense } from 'react';
import { CallbackView } from '@/features/auth';

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={null}>
      <CallbackView />
    </Suspense>
  );
}
