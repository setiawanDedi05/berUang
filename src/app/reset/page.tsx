import { Suspense } from 'react';
import { ResetView } from '@/features/auth';

export default function ResetPage() {
  return (
    <Suspense fallback={null}>
      <ResetView />
    </Suspense>
  );
}
