'use client';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { staffLogin, mfaConfirm, createStaff, type CreateStaffState } from './actions';
import { passkeyAddFinish, passkeyAddStart, passkeySignInFinish, passkeySignInStart, passkeyStepUpStart } from './passkey-actions';
import { AuthAppIcon, EyeIcon, FaceIcon } from './auth-ui';
import { forgetSnap, inputRow, playSignedIn, slingshot, snapCard, takeSnap } from './auth-motion';
import { noteConfirm, throwField } from './confirm-motion';

/** The staff sign-in: email and password (then the authenticator code), or a passkey. The form is sent by hand
    (onSubmit) rather than by React's form action, so the email stays in its field after a refusal; without script it
    is a plain post to the same action. A refused password is flung out of its field (slingshot, auth-motion.ts); an
    accepted passkey curls its line into the ring the dashboard opens from (playSignedIn). */
export function StaffLoginForm() {
  const [state, action, pending] = useActionState(staffLogin, {});
  const passkey = usePasskeySignIn();
  const pwBox = useRef<HTMLDivElement>(null);
  const sentLength = useRef(0);
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    if (!state.message) return;
    const input = pwBox.current?.querySelector('input');
    if (!input) return;
    setWrong(true);
    let live = true;
    input.classList.add('is-thrown');   // its own dots hide while the drawn ones fly
    slingshot(sentLength.current ? inputRow(input, sentLength.current) : null).then(() => {
      input.classList.remove('is-thrown');
      if (live) { input.value = ''; input.focus(); }
    });
    return () => { live = false; };
  }, [state]);
  function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    sentLength.current = String(fd.get('password') ?? '').length;
    startTransition(() => action(fd));
  }
  return (
    <form action={action} onSubmit={send} className="auth-form" noValidate>
      <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
      <div className="field"><label htmlFor="password">Password</label>
        <PasswordBox id="password" name="password" autoComplete="current-password" boxRef={pwBox} invalid={wrong} describedBy="signin-message" onInput={() => setWrong(false)} /></div>
      <p className={state.message ? 'err' : 'status-line'} role="status" id="signin-message">{state.message ?? ''}</p>
      <button className="btn btn--primary auth-btn" type="submit" disabled={pending}>{pending ? <span className="auth-spin" aria-hidden="true" /> : null}Continue</button>
      {passkey.supported !== false ? (
        <>
          <p className="auth-or">or</p>
          <button className="btn btn--secondary auth-btn" type="button" onClick={passkey.signIn} disabled={passkey.busy || passkey.supported === null}>
            {passkey.busy && !passkey.message ? <span className="auth-spin" aria-hidden="true" /> : <FaceIcon />}Sign in with a passkey</button>
          <p className={passkey.message ? 'err' : 'status-line'} role="status">{passkey.busy && !passkey.message ? 'Waiting for your passkey…' : passkey.message}</p>
        </>
      ) : (
        <p className="t-small muted">This browser or address cannot use passkeys: sign in with your password and code.</p>
      )}
    </form>
  );
}

/** A password field with the eye that shows what was typed (and hides it again). `children` sit in the field's box:
    the line under a new password (NewPasswordField). */
export function PasswordBox({ id, name, autoComplete, minLength, boxRef, invalid, describedBy, onInput, children }: {
  id: string; name: string; autoComplete: string; minLength?: number; boxRef?: React.Ref<HTMLDivElement>; invalid?: boolean;
  describedBy?: string; onInput?: (e: React.FormEvent<HTMLInputElement>) => void; children?: React.ReactNode;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="auth-pw" ref={boxRef}>
      <input id={id} name={name} type={shown ? 'text' : 'password'} autoComplete={autoComplete} minLength={minLength} required
        aria-invalid={invalid || undefined} aria-describedby={describedBy} onInput={onInput} autoCapitalize="none" spellCheck={false} />
      <button className="auth-eye" type="button" aria-label={shown ? 'Hide the password' : 'Show the password'} aria-pressed={shown} aria-controls={id}
        onClick={() => setShown((v) => !v)}><EyeIcon off={shown} /></button>
      {children}
    </div>
  );
}

/** A new staff member's own password (/admin/password, the first time): the line under the field sags red while the
    password is too short or only letters, and runs straight and lime once it will be accepted. The same rule as the
    server's (passwordProblem in lib/auth/password.ts): 12 to 200 characters, not only the letters a to z. Sent too
    weak, it is flung out of the field there and then (as in the reel); sent fine, the card is kept for the ring. */
export function NewPasswordField() {
  const [value, setValue] = useState('');
  const pwBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const input = pwBox.current?.querySelector('input'), form = input?.form;
    if (!input || !form) return;
    const sent = (e: SubmitEvent) => {
      const v = input.value;
      if (v.length < 12 || v.length > 200 || /^[a-zA-Z]+$/.test(v)) {
        e.preventDefault();   // React's form action then does not run
        input.classList.add('is-thrown');
        slingshot(v ? inputRow(input, v.length) : null).then(() => { input.classList.remove('is-thrown'); input.value = ''; setValue(''); input.focus(); });
        return;
      }
      snapCard(form.closest('.auth-card'), 'password', e.submitter ?? form.querySelector('button[type="submit"]'), inputRow(input, v.length));
    };
    form.addEventListener('submit', sent);
    return () => form.removeEventListener('submit', sent);
  }, []);
  const long = value.length >= 12, mixed = !/^[a-zA-Z]+$/.test(value), ok = long && mixed && value.length <= 200;
  const state = !value ? 'empty' : ok ? 'good' : 'weak';
  const sag = state === 'weak' ? Math.min(12, 3 + Math.max(0, 12 - value.length)) : 0;
  const hint = state === 'empty' || ok ? '12 characters or more, not only letters'
    : !long ? `${12 - value.length} more character${12 - value.length === 1 ? '' : 's'}, not only letters`
    : value.length > 200 ? '200 characters or fewer' : 'Add a number or a symbol';
  return (
    <div className="field"><label htmlFor="next">New password</label>
      <PasswordBox id="next" name="next" autoComplete="new-password" minLength={12} describedBy="next-hint" boxRef={pwBox} onInput={(e) => setValue(e.currentTarget.value)}>
        <svg className="auth-rope" data-state={state} viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d={`M0 2 Q50 ${2 + 2 * sag} 100 2`} /></svg>
      </PasswordBox>
      <p className="auth-hint" data-state={state} id="next-hint">
        <span className="auth-hint__icon" aria-hidden="true">{ok ? <svg viewBox="0 0 24 24"><path d="M6.5 12.5l3.6 3.6 7.4-8" /></svg> : null}</span>{hint}</p>
    </div>
  );
}

/** The authenticator code (signing in, and turning two-factor on): one field, like the password (owner, 2026-12-19:
    one box, not six), its digits large and spaced. Pasting, the phone's suggested code and password managers fill it;
    spaces are dropped ("123 456"). The sixth digit sends it. A refused code is flung out of the field like a refused
    password (its digits turn into dots first); an accepted one curls into the ring the dashboard opens from. */
export function MfaForm({ label }: { label: string }) {
  const [state, action, pending] = useActionState(mfaConfirm, {});
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const [short, setShort] = useState('');
  const [throwing, setThrowing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state.message) return;
    forgetSnap();
    setWrong(true);
    setThrowing(true);
    let live = true;
    const input = field.current;
    slingshot(input && input.value ? inputRow(input, input.value.length) : null).then(() => {
      if (!live) return;
      setThrowing(false); setCode(''); input?.focus();
    });
    return () => { live = false; };
  }, [state]);
  function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || throwing) return;
    const fd = new FormData(e.currentTarget);
    if (String(fd.get('code') ?? '').length !== 6) { setShort('Type all six digits from your authenticator app.'); field.current?.focus(); return; }
    const f = e.currentTarget;
    snapCard(f.closest('.auth-card'), 'code', f.querySelector('button[type="submit"]'), field.current ? inputRow(field.current, 6) : null);
    startTransition(() => action(fd));
  }
  function type(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(v); setWrong(false); setShort('');
    if (v.length === 6 && code.length < 6 && !pending) requestAnimationFrame(() => form.current?.requestSubmit());
  }
  const message = short || state.message || '';
  return (
    <form action={action} onSubmit={send} className="auth-form" ref={form} noValidate>
      <div className="field auth-code"><label htmlFor="code"><AuthAppIcon />Code from your authenticator app</label>
        <input ref={field} id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={7} required
          className={throwing ? 'is-thrown' : undefined} value={code} onChange={type} aria-invalid={wrong || undefined} aria-describedby="code-message" />
      </div>
      <p className={message ? 'err' : 'status-line'} role="status" id="code-message">{message}</p>
      <button className="btn btn--primary auth-btn" type="submit" disabled={pending}>{pending ? <span className="auth-spin" aria-hidden="true" /> : null}{label}</button>
    </form>
  );
}

/** Staff and roles > Add a staff member. The one-time password comes back to this form and is shown here once: it is
    never put in the page's address, so it does not stay in the browser's history. */
export function CreateStaffForm({ roles }: { roles: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(createStaff, {} as CreateStaffState);
  return (
    <form action={action} className="panel-box"><h2>Add a staff member</h2>
      {state.password ? (
        <div className="flash" role="status">
          <p>Account created for {state.email}. Give them this one-time password in person or by phone, never by email:</p>
          <p className="mono">{state.password}</p>
          <p className="t-small">It is shown only now. At their first sign-in they set up two-factor sign-in, then choose their own password.</p>
        </div>
      ) : null}
      {state.error ? <p className="flash flash--error" role="alert">{state.error}</p> : null}
      <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" required /></div>
      <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" /></div>
      <div className="field"><label htmlFor="role">Role</label><select id="role" name="role" defaultValue="sales">{roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>
      <p className="t-small">Administrators: everything. Sales managers: inquiries, quotations, customers, orders, shipping, exports. Content editors: catalogue, pages, articles, translations, proof. Production managers: production stages and shipping.</p>
      <div><button className="btn btn--primary" type="submit" disabled={pending}>Create the account</button></div>
    </form>
  );
}

// ------------------------------------------------------------------ passkeys (server side: ./passkey-actions)
/** Whether this browser, on this address, can use passkeys at all: null until known (after hydration). Plain http on
    a network address (a phone opening http://192.168.x.x:3000) cannot. */
function usePasskeySupport(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => setOk(browserSupportsWebAuthn()), []);
  return ok;
}

/** The browser's own refusals, in words. */
function passkeyProblem(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const code = (err as { code?: string } | null)?.code ?? '';
  if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || name === 'InvalidStateError') return 'This device already holds a passkey for your account on this site. Nothing was added.';
  if (name === 'NotAllowedError' || name === 'AbortError') return 'The passkey window was closed or timed out, so nothing happened. Try again when you are ready.';
  if (name === 'SecurityError') return 'This address cannot use passkeys. Open the admin at the site’s https address (or localhost on this computer).';
  return 'The passkey did not work on this device. Try again, or use your password and authenticator code.';
}

/** "Sign in with a passkey" (in StaffLoginForm). The browser offers the passkeys it holds for this site, or a QR code
    to use a phone; Face ID, a fingerprint or the device PIN unlocks it, and that is the whole sign-in. */
function usePasskeySignIn() {
  const supported = usePasskeySupport();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function signIn(e?: React.MouseEvent<HTMLButtonElement>) {
    const btn = e?.currentTarget ?? null;
    setBusy(true); setMessage('');
    let leaving = false;
    try {
      const start = await passkeySignInStart();
      if (!start.options) { setMessage(start.message ?? 'Passkey sign-in is not available here.'); return; }
      const answer = await startAuthentication({ optionsJSON: start.options });
      const done = await passkeySignInFinish(answer);
      if (done.ok) {
        // the card empties and the line curls into the ring, here; the dashboard opens from it (auth-motion.ts)
        leaving = true;
        const card = btn?.closest('.auth-card') ?? document.querySelector('.auth-card');
        const pw = card?.querySelector<HTMLInputElement>('.auth-pw input');
        snapCard(card, 'passkey', btn, pw ? (pw.value ? inputRow(pw, pw.value.length) : inputRow(pw, 6, true)) : null);
        playSignedIn(takeSnap(), 'passkey', () => window.location.assign('/admin'));
        return;
      }
      setMessage(done.message ?? 'The passkey could not be confirmed.');
    } catch (err) {
      setMessage(passkeyProblem(err));
    } finally {
      if (!leaving) setBusy(false);
    }
  }
  return { supported, busy, message, signIn };
}

/** "Add a passkey" (Your account): a name, a fresh authenticator code, then the device makes the passkey. */
export function AddPasskeyForm() {
  const supported = usePasskeySupport();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (supported === false) {
    return <p className="t-small">This browser cannot make passkeys on this address. Open the admin at the site’s https address, or at localhost on this computer.</p>;
  }
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const name = String(fd.get('name') ?? '').trim();
    setBusy(true); setMessage('');
    let leaving = false;
    try {
      const start = await passkeyAddStart({ name, code: String(fd.get('code') ?? '') });
      if (!start.options) {
        setMessage(start.message ?? 'A passkey cannot be added here.');
        const code = form.elements.namedItem('code');
        if (code instanceof HTMLInputElement && code.value && /code/i.test(start.message ?? '')) throwField(code, code.value);
        return;
      }
      const answer = await startRegistration({ optionsJSON: start.options });
      const done = await passkeyAddFinish(answer);
      if (done.ok) {
        leaving = true;
        noteConfirm();
        window.location.assign(`/admin/account?ok=${encodeURIComponent(`Passkey “${name}” added. Next time, choose “Sign in with a passkey” on the sign-in page.`)}`);
        return;
      }
      setMessage(done.message ?? 'Nothing was added.');
    } catch (err) {
      setMessage(passkeyProblem(err));
    } finally {
      if (!leaving) { setBusy(false); const code = form.elements.namedItem('code'); if (code instanceof HTMLInputElement) code.value = ''; }
    }
  }
  return (
    <form className="block" onSubmit={add}>
      <div className="field"><label htmlFor="pk-name">Name it, so you know which device it is</label>
        <input id="pk-name" name="name" type="text" maxLength={60} placeholder="For example: Salman’s iPhone" autoComplete="off" required /></div>
      <div className="field"><label htmlFor="pk-code">Code from your authenticator app</label>
        <input id="pk-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required /></div>
      <div className="btn-row"><button className="btn btn--primary" type="submit" disabled={busy || supported === null}>Add a passkey</button></div>
      <p className={message ? 'err' : 'status-line'} role="status">{busy && !message ? 'Follow the steps your browser shows…' : message}</p>
    </form>
  );
}

/** Inside a deletion's form: confirms with one of your passkeys instead of the authenticator code. The device's answer
    goes into the form's hidden "passkey" field and the form is sent as usual; the server checks it (requireStepUp). */
export function PasskeyConfirm({ label, quiet = false }: { label: string; /** a plain button, for a change that is not a deletion */ quiet?: boolean }) {
  const supported = usePasskeySupport();
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supported) return null;
  async function confirm() {
    const form = box.current?.closest('form');
    if (!form) return;
    // the form's other checks (the typed SKU, say) still apply; only the code may stay empty
    const code = form.querySelector<HTMLInputElement>('input[name="code"]');
    if (code) code.required = false;
    if (!form.reportValidity()) { if (code) code.required = true; return; }
    setBusy(true); setMessage('');
    let sent = false;
    try {
      const start = await passkeyStepUpStart();
      if (!start.options) { setMessage(start.message ?? 'Use the code from your authenticator app.'); return; }
      const answer = await startAuthentication({ optionsJSON: start.options });
      const field = form.querySelector<HTMLInputElement>('input[name="passkey"]');
      if (!field) return;
      field.value = JSON.stringify(answer);
      sent = true;
      form.requestSubmit();
    } catch (err) {
      setMessage(passkeyProblem(err));
    } finally {
      if (!sent) { setBusy(false); if (code) code.required = true; }
    }
  }
  return (
    <div className="passkey-confirm" ref={box}>
      <input type="hidden" name="passkey" defaultValue="" />
      <p className="t-small">Or, instead of the code, confirm with your passkey (Face ID, fingerprint or device PIN):</p>
      <div className="btn-row"><button className={quiet ? 'btn btn--secondary' : 'btn btn--quiet-danger'} type="button" onClick={confirm} disabled={busy}>{label}</button></div>
      {message ? <p className="err" role="status">{message}</p> : null}
    </div>
  );
}
