import { redirect } from 'next/navigation';
import { companyName } from '@/lib/data';
import { readSession } from '@/lib/auth/session';
import { AuthHead } from '../auth-ui';
import { MfaForm } from '../forms';

export default async function Mfa() {
  const company = await companyName();
  const u = await readSession('staff');
  if (!u) redirect('/admin/login');
  if (!u.mfaEnabledAt) redirect('/admin/mfa/setup');
  if (u.session.mfaVerified) redirect('/admin');
  return (
    <>
      <AuthHead title="Two-factor sign-in" company={company} />
      <p className="auth-lead">Open your authenticator app and type the current code for {company}.</p>
      <MfaForm label="Sign in" />
    </>
  );
}
