import { RegisterView, RedirectIfAuthenticated } from '@/features/auth';

export default function RegisterPage() {
  return (
    <RedirectIfAuthenticated>
      <RegisterView />
    </RedirectIfAuthenticated>
  );
}
