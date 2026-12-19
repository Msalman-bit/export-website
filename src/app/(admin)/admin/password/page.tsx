import { requireStaff } from '@/lib/auth/session';
import { companyName } from '@/lib/data';
import { Flash, type SP } from '../ui';
import { chooseOwnPassword, staffLogout } from '../actions';
import { AuthHead } from '../auth-ui';
import { NewPasswordField, PasswordBox } from '../forms';
import { ConfirmWatch } from '../confirm-motion';

/* Choosing your own password. A new staff member lands here after their first sign-in with the one-time password an
   administrator gave them, and nothing else in the admin opens until they have chosen one (requireStaff): the layout
   shows it in the sign-in card, with the line under the new password that turns lime once it will be accepted, and a
   way to sign out. Anyone signed in can also change their password here (Your account links to it), inside the admin. */
export default async function ChoosePassword({ searchParams }: { searchParams: SP }) {
  const u = await requireStaff(undefined, { passwordPage: true });
  const sp = await searchParams;
  if (u.mustChangePassword) {
    const company = await companyName();
    return (
      <>
        <AuthHead title="Choose your own password" company={company} />
        <p className="auth-lead">You signed in with a one-time password. Choose your own now: the admin opens once it is set.</p>
        <Flash sp={sp} />
        <form action={chooseOwnPassword} className="auth-form" noValidate>
          <div className="field"><label htmlFor="current">The one-time password</label>
            <PasswordBox id="current" name="current" autoComplete="current-password" /></div>
          <NewPasswordField />
          <div className="field"><label htmlFor="confirm">The new password again</label>
            <PasswordBox id="confirm" name="confirm" autoComplete="new-password" minLength={12} /></div>
          <ConfirmWatch done={false} />
          <button className="btn btn--primary auth-btn" type="submit">Set my password</button>
        </form>
        <form action={staffLogout} className="auth-foot"><button className="auth-link" type="submit">Sign out</button></form>
      </>
    );
  }
  return (
    <>
      <div className="admin-head"><h1>Change your password</h1></div>
      <Flash sp={sp} />
      <form action={chooseOwnPassword} className="panel-box">
        <div className="field"><label htmlFor="current">Current password</label>
          <input id="current" name="current" type="password" autoComplete="current-password" required /></div>
        <div className="field"><label htmlFor="next">New password (12 characters or more, not only letters)</label>
          <input id="next" name="next" type="password" autoComplete="new-password" minLength={12} required /></div>
        <div className="field"><label htmlFor="confirm">The new password again</label>
          <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required /></div>
        <ConfirmWatch />
        <div><button className="btn btn--primary" type="submit">Change the password</button></div>
      </form>
    </>
  );
}
