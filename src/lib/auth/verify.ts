import { and, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import * as s from '../db/schema';
import { sha256 } from '../security/crypto';
import { readSession } from './session';

/* Confirming a customer's email address (the link in "Confirm your email address").

   Anyone can register with any email address, and until it is confirmed the account keeps the password of whoever
   registered first; registering again with the same address only sends a new link. So the link alone must not hand
   the account to whoever typed that first password: opened in the browser that is signed in to the account (the one
   that registered, the usual case), one button confirms it; opened anywhere else, the person confirming chooses the
   account's password, and every other sign-in to it ends. Only the owner of the inbox has the link, so the owner of
   the inbox ends up holding the account.

   Not a 'use server' file: nothing here can be called from the browser on its own; the account actions call it. */

/** The unused, unexpired confirmation token, if this is one. */
export async function verifyToken(token: string) {
  if (!token || token.length > 100) return null;
  const db = await getDb();
  const [t] = await db.select().from(s.tokens)
    .where(and(eq(s.tokens.tokenHash, sha256(token)), eq(s.tokens.purpose, 'verify'), isNull(s.tokens.usedAt), gt(s.tokens.expiresAt, new Date())))
    .limit(1);
  return t ?? null;
}

/** What the confirmation page asks for: nothing more ('button': this browser is signed in to the account), a new
    password ('password': any other browser), or nothing at all ('invalid': expired or already used). */
export async function confirmationKind(token: string): Promise<'button' | 'password' | 'invalid'> {
  const t = await verifyToken(token);
  if (!t) return 'invalid';
  const signedIn = await readSession('customer');
  return signedIn?.id === t.userId ? 'button' : 'password';
}

/** Marks the email verified and attaches earlier inquiries sent from it. Returns the account's id, or null when the
    token is expired or already used (it works once). */
export async function consumeVerification(token: string): Promise<string | null> {
  const t = await verifyToken(token);
  if (!t) return null;
  const db = await getDb();
  const used = await db.update(s.tokens).set({ usedAt: new Date() }).where(and(eq(s.tokens.id, t.id), isNull(s.tokens.usedAt))).returning({ id: s.tokens.id });
  if (!used.length) return null; // used in the meantime by a second click
  // the account's other confirmation links (one per registration or "send a new link") stop working too
  await db.update(s.tokens).set({ usedAt: new Date() }).where(and(eq(s.tokens.userId, t.userId), eq(s.tokens.purpose, 'verify'), isNull(s.tokens.usedAt)));
  const [user] = await db.update(s.users).set({ emailVerifiedAt: new Date() }).where(eq(s.users.id, t.userId)).returning();
  if (!user?.companyId) return t.userId;
  // Sales may already have created the buyer's company from an inquiry sent from this (now verified)
  // address: the buyer joins that company, and the empty one made at registration is removed.
  const linked = await db.selectDistinct({ companyId: s.inquiries.companyId }).from(s.inquiries)
    .where(and(eq(s.inquiries.email, user.email), isNotNull(s.inquiries.companyId)));
  const target = linked.length === 1 ? linked[0].companyId : null;
  if (target && target !== user.companyId) {
    const fresh = user.companyId;
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.inquiries).where(eq(s.inquiries.companyId, fresh));
    const [{ m }] = await db.select({ m: sql<number>`count(*)::int` }).from(s.users).where(eq(s.users.companyId, fresh));
    if (n === 0 && m === 1) {
      await db.update(s.users).set({ companyId: target }).where(eq(s.users.id, user.id));
      await db.update(s.customisations).set({ companyId: target }).where(eq(s.customisations.companyId, fresh));
      await db.delete(s.companies).where(eq(s.companies.id, fresh));
      user.companyId = target;
    }
  }
  await db.update(s.inquiries).set({ companyId: user.companyId, userId: user.id }).where(and(eq(s.inquiries.email, user.email), isNull(s.inquiries.companyId)));
  return user.id;
}
