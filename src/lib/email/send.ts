import { getDb } from '../db/client';
import * as s from '../db/schema';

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

export async function sendEmail(mail: Mail): Promise<{ status: 'sent' | 'logged' | 'failed'; id?: string }> {
  const db = await getDb();
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || 'Monolith Sports <quotes@monolithsports.example>';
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
