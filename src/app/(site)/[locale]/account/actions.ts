'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import * as s from '@/lib/db/schema';
import { hashPassword, verifyPassword, dummyHash, passwordProblem, needsRehash } from '@/lib/auth/password';
import { createSession, destroySession, destroyAllSessions, readSession, requireCustomer } from '@/lib/auth/session';
import { randomToken, sha256 } from '@/lib/security/crypto';
import { rateLimit, LIMITS } from '@/lib/security/rate-limit';
import { keyFrom } from '@/lib/security/request';
import { sendEmail } from '@/lib/email/send';
import { verifyEmail, resetEmail } from '@/lib/email/templates';
import { siteUrl } from '@/lib/seo';
import { audit, track } from '@/lib/audit';
import { isKnownCountry, isOfferedCountry } from '@/lib/inquiry/countries';
import { isLocale } from '@/lib/i18n/config';
import { confirmationKind, consumeVerification } from '@/lib/auth/verify';

/* Customer account actions. Server Actions are POST-only and Next.js checks their Origin against the
   host, which is the CSRF defence here; every input is validated again on the server. */

export type FormState = { errors?: Record<string, string>; message?: string; ok?: boolean };

const loc = (fd: FormData) => { const l = String(fd.get('locale') || 'en'); return isLocale(l) ? l : 'en'; };
const ipKey = async () => keyFrom(await headers());

async function issueToken(userId: string, purpose: 'verify' | 'reset', hours: number) {
  const db = await getDb();
  const token = randomToken(32);
  await db.insert(s.tokens).values({ userId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + hours * 3600_000) });
  return token;
}

export async function register(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  if (!rateLimit(`reg:${await ipKey()}`, LIMITS.register).ok) return { message: 'Too many sign-ups from this connection. Try again in an hour.' };
  if (String(fd.get('company_website') || '')) return { message: 'Check your email to confirm the address.' };
  const parsed = z.object({
    company: z.string().trim().min(2, 'Enter your company name.').max(120),
    name: z.string().trim().min(2, 'Enter your name.').max(120),
    email: z.string().trim().toLowerCase().email('Enter a business email address, for example name@club.com.').max(160),
    country: z.string().refine(isOfferedCountry, 'Select your country.'),
    password: z.string(),
    terms: z.literal('on', { error: 'Accept the terms to open an account.' }),
  }).safeParse(Object.fromEntries(fd));
  const errors: Record<string, string> = {};
  if (!parsed.success) for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
  const pw = String(fd.get('password') || '');
  const problem = passwordProblem(pw);
  if (problem) errors.password = problem;
  if (Object.keys(errors).length || !parsed.success) return { errors };

  const db = await getDb();
  const d = parsed.data;
  const [existing] = await db.select().from(s.users).where(and(eq(s.users.email, d.email), eq(s.users.kind, 'customer'))).limit(1);
  if (existing) {
    // the same answer as a new account, so the form cannot be used to find out who has one
    if (!existing.emailVerifiedAt) {
      const token = await issueToken(existing.id, 'verify', 24);
      await sendEmail({ to: existing.email, ...verifyEmail({ name: existing.name, url: `${siteUrl()}/${locale}/account/verify/${token}` }) });
    }
    redirect(`/${locale}/account/verify?sent=1`);
  }
  const [company] = await db.insert(s.companies).values({ name: d.company, country: d.country }).returning();
  const [user] = await db.insert(s.users).values({
    email: d.email, passwordHash: await hashPassword(pw), name: d.name, kind: 'customer', role: 'owner', companyId: company.id,
  }).returning();
  const token = await issueToken(user.id, 'verify', 24);
  await sendEmail({ to: user.email, ...verifyEmail({ name: user.name, url: `${siteUrl()}/${locale}/account/verify/${token}` }) });
  await createSession(user.id, 'customer');
  await track('customer_registered', { locale });
  redirect(`/${locale}/account/verify?sent=1`);
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  if (!email || !password) return { errors: { ...(email ? {} : { email: 'Enter your email address.' }), ...(password ? {} : { password: 'Enter your password.' }) } };
  const ip = await ipKey();
  if (!rateLimit(`login:${ip}`, LIMITS.login).ok || !rateLimit(`login:${email}`, LIMITS.login).ok) return { message: 'Too many attempts. Wait 15 minutes and try again.' };
  const db = await getDb();
  const [user] = await db.select().from(s.users).where(and(eq(s.users.email, email), eq(s.users.kind, 'customer'))).limit(1);
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));
  if (!user || !ok || user.disabledAt || (user.lockedUntil && user.lockedUntil > new Date())) {
    if (user && !ok) {
      const fails = user.failedLogins + 1;
      await db.update(s.users).set({ failedLogins: fails, lockedUntil: fails >= 10 ? new Date(Date.now() + 15 * 60_000) : user.lockedUntil }).where(eq(s.users.id, user.id));
    }
    return { message: 'The email address or password is incorrect.' };
  }
  await db.update(s.users).set({
    failedLogins: 0, lockedUntil: null, lastLoginAt: new Date(),
    ...(needsRehash(user.passwordHash) ? { passwordHash: await hashPassword(password) } : {}),
  }).where(eq(s.users.id, user.id));
  await createSession(user.id, 'customer');
  await audit({ id: user.id, email: user.email }, 'customer.login', 'user', user.id);
  redirect(user.emailVerifiedAt ? `/${locale}/account` : `/${locale}/account/verify`);
}

export async function logout(fd: FormData) {
  await destroySession('customer');
  redirect(`/${loc(fd)}/account/login`);
}

export async function resendVerification(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const user = await readSession('customer');
  if (!user) redirect(`/${locale}/account/login`);
  if (!rateLimit(`resend:${user.id}`, LIMITS.reset).ok) return { message: 'We have already sent several links. Check your spam folder, or wait an hour.' };
  const token = await issueToken(user.id, 'verify', 24);
  await sendEmail({ to: user.email, ...verifyEmail({ name: user.name, url: `${siteUrl()}/${locale}/account/verify/${token}` }) });
  return { ok: true, message: 'A new confirmation link has been sent.' };
}

/* The button on the confirmation page (the link in "Confirm your email address"). In the browser signed in to the
   account it only confirms; in any other browser the person also chooses the account's password, and every other
   sign-in to the account ends, so someone who registered first with another person's address cannot keep the account
   once its owner confirms it (src/lib/auth/verify.ts). */
export async function confirmEmail(fd: FormData) {
  const locale = loc(fd);
  const token = String(fd.get('token') || '').slice(0, 100);
  const page = `/${locale}/account/verify/${encodeURIComponent(token)}`;
  const kind = await confirmationKind(token);
  if (kind === 'invalid') redirect(`${page}?done=0`);
  const pw = String(fd.get('password') || '');
  if (kind === 'password') {
    const problem = passwordProblem(pw);
    if (problem) redirect(`${page}?error=${encodeURIComponent(problem)}`);
    if (pw !== String(fd.get('confirm') || '')) redirect(`${page}?error=${encodeURIComponent('The two passwords do not match.')}`);
  }
  const userId = await consumeVerification(token);
  if (!userId) redirect(`${page}?done=0`);
  if (kind === 'password') {
    const db = await getDb();
    const [user] = await db.update(s.users).set({ passwordHash: await hashPassword(pw), failedLogins: 0, lockedUntil: null })
      .where(eq(s.users.id, userId)).returning({ id: s.users.id, email: s.users.email });
    await destroyAllSessions(userId);
    await createSession(userId, 'customer');
    await audit(user ?? null, 'customer.email_confirmed', 'user', userId, { newPassword: true });
  } else {
    await audit(null, 'customer.email_confirmed', 'user', userId, { newPassword: false });
  }
  redirect(`${page}?done=1`);
}

export async function forgot(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const email = String(fd.get('email') || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { errors: { email: 'Enter your email address, for example name@club.com.' } };
  if (!rateLimit(`forgot:${await ipKey()}`, LIMITS.reset).ok) return { message: 'Too many requests. Try again in an hour.' };
  // also per address, so nobody can fill one person's inbox with reset emails by asking from many connections; the
  // answer below stays the same whether or not an account exists
  if (!rateLimit(`forgot:${email}`, LIMITS.reset).ok) return { ok: true, message: 'If an account exists for that address, a reset link has been sent. It is valid for one hour.' };
  const db = await getDb();
  const [user] = await db.select().from(s.users).where(and(eq(s.users.email, email), eq(s.users.kind, 'customer'))).limit(1);
  if (user && !user.disabledAt) {
    const token = await issueToken(user.id, 'reset', 1);
    await sendEmail({ to: user.email, ...resetEmail({ name: user.name, url: `${siteUrl()}/${locale}/account/reset?token=${token}` }) });
  }
  return { ok: true, message: 'If an account exists for that address, a reset link has been sent. It is valid for one hour.' };
}

export async function reset(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const token = String(fd.get('token') || '');
  const pw = String(fd.get('password') || '');
  const problem = passwordProblem(pw);
  if (problem) return { errors: { password: problem } };
  if (pw !== String(fd.get('confirm') || '')) return { errors: { confirm: 'The two passwords do not match.' } };
  const db = await getDb();
  const [t] = await db.select().from(s.tokens).where(and(eq(s.tokens.tokenHash, sha256(token)), eq(s.tokens.purpose, 'reset'), isNull(s.tokens.usedAt), gt(s.tokens.expiresAt, new Date()))).limit(1);
  if (!t) return { message: 'This reset link has expired or has already been used. Please request a new one.' };
  await db.update(s.tokens).set({ usedAt: new Date() }).where(eq(s.tokens.id, t.id));
  await db.update(s.users).set({ passwordHash: await hashPassword(pw), failedLogins: 0, lockedUntil: null }).where(eq(s.users.id, t.userId));
  await destroyAllSessions(t.userId);
  await audit({ id: t.userId, email: '' }, 'customer.password_reset', 'user', t.userId);
  redirect(`/${locale}/account/login?reset=1`);
}

export async function updateCompany(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const user = await requireCustomer(locale);
  const parsed = z.object({
    name: z.string().trim().min(2, 'Enter the company name.').max(120),
    country: z.string().refine(isKnownCountry, 'Select a country.'),
    website: z.string().trim().max(200).refine((v) => !v || /^https?:\/\/[^\s]+$/.test(v), 'Start the address with https://.'),
    address: z.string().trim().max(500),
    phone: z.string().trim().max(40).regex(/^[+\d\s().-]*$/, 'Use digits, spaces and + only.'),
    preferredCurrency: z.enum(['EUR', 'GBP', 'USD']),
  }).safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors };
  }
  const db = await getDb();
  await db.update(s.companies).set({ ...parsed.data, updatedAt: new Date() }).where(eq(s.companies.id, user.companyId));
  await audit({ id: user.id, email: user.email }, 'customer.company_updated', 'company', user.companyId);
  return { ok: true, message: 'Company details saved.' };
}

export async function sendCustomerMessage(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const user = await requireCustomer(locale);
  if (!rateLimit(`msg:${user.id}`, LIMITS.message).ok) return { message: 'You have sent many messages in the last hour. Please wait a little, or email the sales team.' };
  const body = String(fd.get('body') || '').trim();
  if (body.length < 2) return { errors: { body: 'Enter your message.' } };
  if (body.length > 4000) return { errors: { body: 'Keep the message under 4,000 characters.' } };
  const inquiryId = String(fd.get('inquiryId') || '') || null;
  const db = await getDb();
  if (inquiryId) {
    const [own] = await db.select({ id: s.inquiries.id }).from(s.inquiries).where(and(eq(s.inquiries.id, inquiryId), eq(s.inquiries.companyId, user.companyId))).limit(1);
    if (!own) return { message: 'That request is not on your account.' };
  }
  await db.insert(s.messages).values({ companyId: user.companyId, inquiryId, authorId: user.id, fromStaff: false, body });
  const notify = process.env.ADMIN_NOTIFY_EMAIL?.trim();
  if (notify) await sendEmail({ to: notify, subject: `Customer message from ${user.email}`, html: `<p>${body.replace(/[<>&]/g, '')}</p>`, text: body });
  return { ok: true, message: 'Message sent to the sales team.' };
}
