import { requireStaff } from '@/lib/auth/session';
import { Flash, type SP } from '../ui';
import { chooseOwnPassword } from '../actions';

/* Choosing your own password. A new staff member lands here after their first sign-in with the one-time password an
   administrator gave them, and nothing else in the admin opens until they have chosen one (requireStaff). Anyone
   signed in can also change their password here (Your account links to it). */
export default async function ChoosePassword({ searchParams }: { searchParams: SP }) {
  const u = await requireStaff(undefined, { passwordPage: true });
  const sp = await searchParams;
  const first = u.mustChangePassword;
  return (
    <>
      <div className="admin-head"><h1>{first ? 'Choose your own password' : 'Change your password'}</h1></div>
      <Flash sp={sp} />
      <form action={chooseOwnPassword} className="panel-box">
        {first ? <p>You signed in with a one-time password. Choose your own now: the admin opens once it is set.</p> : null}
        <div className="field"><label htmlFor="current">{first ? 'The one-time password' : 'Current password'}</label>
          <input id="current" name="current" type="password" autoComplete="current-password" required /></div>
        <div className="field"><label htmlFor="next">New password (12 characters or more, not only letters)</label>
          <input id="next" name="next" type="password" autoComplete="new-password" minLength={12} required /></div>
        <div className="field"><label htmlFor="confirm">The new password again</label>
          <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required /></div>
        <div><button className="btn btn--primary" type="submit">{first ? 'Set my password' : 'Change the password'}</button></div>
      </form>
    </>
  );
}
