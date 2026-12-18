import { redirect } from 'next/navigation';
import { companyName } from '@/lib/data';
import { readSession } from '@/lib/auth/session';
import { mfaSetupData } from '../../actions';
import { AuthHead } from '../../auth-ui';
import { MfaForm } from '../../forms';

export default async function MfaSetup() {
  const company = await companyName();
  const u = await readSession('staff');
  if (!u) redirect('/admin/login');
  if (u.mfaEnabledAt) redirect(u.session.mfaVerified ? '/admin' : '/admin/mfa');
  const data = await mfaSetupData();
  if (!data) redirect('/admin/login');
  return (
    <>
      <AuthHead title="Set up two-factor sign-in" company={company} />
      <p className="auth-lead">Every staff account signs in with a password and a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy).</p>
      <ol className="auth-steps">
        <li>Scan this code with the app, or type the key below into it.</li>
        <li>Type the six-digit code the app shows.</li>
      </ol>
      <figure className="auth-qr">
        <img className="qr" src={data.qr} alt="QR code for the authenticator app" width={184} height={184} />
        <figcaption className="mono">{data.secret.match(/.{1,4}/g)?.join(' ')}</figcaption>
      </figure>
      <MfaForm label="Turn on two-factor sign-in" />
    </>
  );
}
