import { getDb } from '../db/client';
import * as s from '../db/schema';
import { companyName } from '../data';
import { DEFAULT_COMPANY, withName } from '../brand';

/* Transactional email through Resend's HTTP API (no SDK). Without RESEND_API_KEY the message is kept in
   the outbox table (Admin > Outbox) with status "logged", so every flow can be tested without sending. */

/** `secret`: a link that opens the recipient's account (email confirmation, password reset). It goes to the recipient
    only: where emails are really sent, the outbox copy staff can read shows a placeholder instead (see keptCopy). */
export type Mail = { to: string; subject: string; html: string; text: string; replyTo?: string; secret?: string };

export const LINK_REMOVED = '[link removed: sent to the customer only]';

const escHtml = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The copy of an email kept in the outbox. Where an email service sends the message (RESEND_API_KEY set: the live
    site), a secret link is replaced, so nobody who can open Admin > Outbox can use a customer's reset or confirmation
    link. Without an email service (this computer, a test copy) the outbox is the only place the link exists, so it
    stays. */
export function keptCopy(mail: Mail, sending: boolean): { html: string; text: string } {
  if (!sending || !mail.secret) return { html: mail.html, text: mail.text };
  const hide = (body: string, ...forms: string[]) => forms.reduce((b, f) => b.split(f).join(LINK_REMOVED), body);
  return { html: hide(mail.html, mail.secret, escHtml(mail.secret)), text: hide(mail.text, mail.secret) };
}

/** The templates name the company by its default name (lib/brand.ts): the name from Admin > Settings takes its place
    in the subject, the html (escaped) and the plain text. */
export function namedMail(mail: Mail, name: string): Mail {
  if (name === DEFAULT_COMPANY) return mail;
  return { ...mail, subject: withName(mail.subject, name), html: mail.html.split(escHtml(DEFAULT_COMPANY)).join(escHtml(name)), text: withName(mail.text, name) };
}

export async function sendEmail(original: Mail): Promise<{ status: 'sent' | 'logged' | 'failed'; id?: string }> {
  const db = await getDb();
  const name = await companyName();
  const mail = namedMail(original, name);
  const key = process.env.RESEND_API_KEY?.trim();
  // the sender's name follows Settings unless EMAIL_FROM gives a whole "Name <address>"
  const from = process.env.EMAIL_FROM?.trim() || `${name.replace(/[<>"\r\n]/g, '')} <quotes@monolithsports.example>`;
  let status: 'sent' | 'logged' | 'failed' = 'logged';
  let providerId = '', error = '';
  if (key) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text, reply_to: mail.replyTo }),
        signal: AbortSignal.timeout(15_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok) { status = 'sent'; providerId = body.id ?? ''; }
      else { status = 'failed'; error = body.message ?? `HTTP ${res.status}`; }
    } catch (e) {
      status = 'failed'; error = e instanceof Error ? e.message : String(e);
    }
  }
  const copy = keptCopy(mail, !!key);
  await db.insert(s.emailOutbox).values({ to: mail.to, subject: mail.subject, html: copy.html, text: copy.text, status, providerId, error });
  if (status === 'failed') console.error('[email] failed', mail.subject, error);
  return { status, id: providerId || undefined };
}
