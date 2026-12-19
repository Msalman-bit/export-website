import { asc, count, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import * as s from '@/lib/db/schema';
import { requireStaff } from '@/lib/auth/session';
import { ROLE_LABELS } from '@/lib/auth/rbac';
import { Flash, day, type SP } from '../ui';
import { updateStaff, changeOwnPassword } from '../actions';
import { CreateStaffForm } from '../forms';
import { ConfirmWatch } from '../confirm-motion';

export default async function Users({ searchParams }: { searchParams: SP }) {
  const me = await requireStaff('users.manage');
  const sp = await searchParams;
  const db = await getDb();
  const staff = await db.select().from(s.users).where(eq(s.users.kind, 'staff')).orderBy(asc(s.users.email));
  const passkeys = new Map((await db.select({ userId: s.passkeys.userId, n: count() }).from(s.passkeys).groupBy(s.passkeys.userId)).map((r) => [r.userId, r.n]));
  return (
    <>
      <div className="admin-head"><h1>Staff and roles</h1></div>
      <Flash sp={sp} />
      <div className="table-wrap"><table className="data"><thead><tr><th>Person</th><th>Role</th><th>Two-factor</th><th>Last sign-in</th><th>Access</th></tr></thead><tbody>
        {staff.map((u) => (
          <tr key={u.id}><td>
            {/* the name, as the dashboard's greeting and the menu show it to this person and colleagues see it */}
            <form action={updateStaff} className="inline-form"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value="name" />
              <label className="sr-only" htmlFor={`n-${u.id}`}>Name of {u.email}</label>
              <input id={`n-${u.id}`} name="name" defaultValue={u.name} maxLength={60} required autoComplete="off" className="staff-name" />
              <button className="btn-text" type="submit">Save<span className="sr-only"> the name</span></button></form>
            <br /><span className="t-small muted">{u.email}</span></td>
            <td><form action={updateStaff} className="inline-form"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value="role" />
              <label className="sr-only" htmlFor={`r-${u.id}`}>Role of {u.email}</label>
              <select id={`r-${u.id}`} name="role" defaultValue={u.role}>{s.STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select><button className="btn-text" type="submit">Save</button></form></td>
            <td>{u.mfaEnabledAt ? 'On' : 'Not set up'}{passkeys.get(u.id) ? <><br /><span className="t-small muted">{passkeys.get(u.id)} {passkeys.get(u.id) === 1 ? 'passkey' : 'passkeys'}</span></> : null}</td><td>{day(u.lastLoginAt) || 'never'}{u.mustChangePassword ? <><br /><span className="t-small muted">still on the one-time password</span></> : null}</td>
            <td>{u.id === me.id ? 'You' : (
              <div className="inline-form">
                <form action={updateStaff}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value={u.disabledAt ? 'enable' : 'disable'} /><button className="btn-text" type="submit">{u.disabledAt ? 'Enable' : 'Disable'}</button></form>
                <form action={updateStaff}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value="reset-mfa" /><button className="btn-text" type="submit">Reset two-factor</button></form>
              </div>
            )}</td></tr>
        ))}
      </tbody></table></div>
      <p className="t-small">Reset two-factor: for a lost or replaced phone. It also removes the person’s passkeys; they set up an authenticator app again at their next sign-in. Each person adds and removes their own passkeys under Your account.</p>
      <div className="cols-even">
        <CreateStaffForm roles={s.STAFF_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} />
        <form action={changeOwnPassword} className="panel-box"><h2>Change your password</h2>
          <div className="field"><label htmlFor="current">Current password</label><input id="current" name="current" type="password" autoComplete="current-password" required /></div>
          <div className="field"><label htmlFor="next">New password (12+ characters)</label><input id="next" name="next" type="password" autoComplete="new-password" required /></div>
          <ConfirmWatch />
          <div><button className="btn btn--secondary" type="submit">Change the password</button></div>
        </form>
      </div>
    </>
  );
}
