import { VerifyView, RedirectIfAuthenticated } from '@/features/auth';

export default function VerifyPage() {
  return (
    <RedirectIfAuthenticated>
      <VerifyView />
    </RedirectIfAuthenticated>
  );
}
