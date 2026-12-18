import { redirect } from 'next/navigation';
import { companyName } from '@/lib/data';
import { readSession } from '@/lib/auth/session';
import { AuthHead } from '../auth-ui';
import { StaffLoginForm } from '../forms';

/* Staff sign-in, inside the layout's card: email and password, then the authenticator code (mfa/), or a passkey, which
   is both at once (Your account > Passkeys). There is no reset by email: an administrator gives a one-time password
   (Staff and roles), and the person chooses their own at the next sign-in (password/). */
export default async function AdminLogin() {
  const company = await companyName();
  const u = await readSession('staff');
  if (u?.session.mfaVerified) redirect('/admin');
  return (
    <>
      <AuthHead title="Staff sign-in" company={company} />
      <StaffLoginForm />
      <p className="auth-foot">Forgot your password? <b>Ask an administrator.</b></p>
    </>
  );
}
