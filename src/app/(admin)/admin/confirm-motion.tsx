'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { usePathname } from 'next/navigation';
import { inputRow, playDone, slingshot } from './auth-motion';

/* The admin's confirmations move as signing in does (owner, 2026-12-19): deleting an inquiry or a product, resetting
   the analytics, renaming the company, adding a passkey, changing your password. A refused code or password is thrown
   out of its field on the rubber band (slingshot), and the reason shows under the form as well as at the top; a
   confirmed change shows the tick with the page's message (playDone). The forms and their server actions are as they
   were: the result is read from the address the action sends the page to (?ok= or ?error=, Flash in ui.tsx). */

const NOTE = 'ms_confirm';
type Sent = { t: number; done: boolean; typed: Record<string, string>; key?: string };

function writeSent(s: Sent) {
  try { sessionStorage.setItem(NOTE, JSON.stringify(s)); } catch { /* private mode: no tick on the next page */ }
}
function readSent(): Sent | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(NOTE) ?? 'null') as Sent | null;
    return s && Date.now() - s.t < 20_000 ? s : null;
  } catch { return null; }
}
function takeSent(): Sent | null {
  const s = readSent();
  try { sessionStorage.removeItem(NOTE); } catch { /* see writeSent */ }
  return s;
}
/** Which form a note belongs to: its page and its fields. */
const formKey = (form: HTMLFormElement) => `${location.pathname}|${[...form.querySelectorAll('input[id]')].map((i) => i.id).join(',')}`;

/** Before a confirmed change loads another page that shows its result (Add a passkey): the tick plays there. */
export function noteConfirm() {
  writeSent({ t: Date.now(), done: true, typed: {} });
}

/** The field a refusal is about, from its message (the server's wording, actions.ts and lib/auth/password.ts). */
function fieldFor(form: HTMLFormElement, message: string) {
  const name = /code/i.test(message) ? 'code'
    : /match/i.test(message) ? 'confirm'
    : /not the current one|of your own/i.test(message) ? 'next'
    : /current password|one-time password is not right/i.test(message) ? 'current'
    : /characters|number or a symbol/i.test(message) ? 'next' : '';
  return name ? form.querySelector<HTMLInputElement>(`input[name="${name}"]`) : null;
}

/** Throws a refused field's characters out on its rubber band, then leaves it empty and marked, with the cursor in it.
    `text` is what was typed (the form may already have emptied the field). */
export function throwField(field: HTMLInputElement, text: string) {
  const details = field.closest('details');
  if (details && !details.open) details.open = true;
  const r = field.getBoundingClientRect();
  if (r.top < 64 || r.bottom > innerHeight - 110) field.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
  field.setAttribute('aria-invalid', 'true');
  field.addEventListener('input', () => field.removeAttribute('aria-invalid'), { once: true });
  field.classList.add('is-thrown');
  slingshot(text ? inputRow(field, text.length, false, text) : null).then(() => {
    field.classList.remove('is-thrown');
    field.value = '';
    field.focus({ preventScroll: true });
  });
}

/** Inside a confirmation's form: notes what was typed as it is sent, and once the answer is back, throws the refused
    field or plays the tick. `done={false}`: no tick (the first password, where the dashboard's own opening follows). */
export function ConfirmWatch({ done = true }: { done?: boolean }) {
  const { pending } = useFormStatus();
  const mark = useRef<HTMLParagraphElement>(null);
  const sent = useRef<Sent | null>(null);
  const [reason, setReason] = useState('');
  useEffect(() => {
    const form = mark.current?.closest('form');
    if (!form) return;
    if (pending) {
      const typed: Record<string, string> = {};
      for (const f of form.querySelectorAll<HTMLInputElement>('input[name="code"], input[name="current"], input[name="next"], input[name="confirm"]')) if (f.value) typed[f.name] = f.value;
      sent.current = { t: Date.now(), done, typed, key: formKey(form) };
      writeSent(sent.current);
      setReason('');
      return;
    }
    // the answer: to this form as it stands, or to the same form drawn anew (Next.js draws a page again when its
    // address changes, here to ?error= or ?ok=, so the form that sent it is gone and this one finds its note)
    const s = sent.current ?? (readSent()?.key === formKey(form) ? readSent() : null);
    sent.current = null;
    if (!s) return;
    const q = new URLSearchParams(window.location.search);
    const error = q.get('error'), ok = q.get('ok');
    if (error) {
      takeSent();
      const field = fieldFor(form, error);
      if (field && s.typed[field.name]) {
        setReason(error);
        field.addEventListener('input', () => setReason(''), { once: true });
        throwField(field, s.typed[field.name]);
      }
    } else if (ok) {
      takeSent();
      if (s.done) playDone(ok);
    }
  }, [pending, done]);
  return <p className={reason ? 'err' : 'confirm-mark'} ref={mark}>{reason}</p>;
}

/** In the admin's layout: the tick for a confirmed change whose answer is another page (a deletion lands on the list). */
export function ConfirmDone() {
  const path = usePathname();
  useEffect(() => {
    const ok = new URLSearchParams(window.location.search).get('ok');
    if (!ok) return;
    const s = takeSent();
    if (s?.done) playDone(ok);
  }, [path]);
  return null;
}
