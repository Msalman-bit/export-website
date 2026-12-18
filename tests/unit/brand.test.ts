import { describe, it, expect } from 'vitest';
import { DEFAULT_COMPANY, cleanCompanyName, withName, COMPANY_NAME_MAX } from '@/lib/brand';
import { namedMail } from '@/lib/email/send';
import { verifyEmail } from '@/lib/email/templates';
import { otpauthUri } from '@/lib/auth/totp';

describe('the company name from Settings', () => {
  it('tidies a typed name: spaces collapsed, ends trimmed, length capped', () => {
    expect(cleanCompanyName('  Acme   Sports \n Ltd ')).toBe('Acme Sports Ltd');
    expect(cleanCompanyName(undefined)).toBe('');
    expect(cleanCompanyName('x'.repeat(200))).toHaveLength(COMPANY_NAME_MAX);
  });

  it('puts the name in place of the default one, every time it appears, and leaves other text alone', () => {
    expect(withName('Request a quotation | Monolith Sports', 'Acme')).toBe('Request a quotation | Acme');
    expect(withName('Monolith Sports: made for Monolith Sports buyers', 'Acme')).toBe('Acme: made for Acme buyers');
    expect(withName('Über Monolith Sports', 'Acme & Co')).toBe('Über Acme & Co');
    expect(withName('No name here', 'Acme')).toBe('No name here');
    // a name that contains the default one is put in once, not again and again
    expect(withName('About Monolith Sports', 'Monolith Sports Ltd')).toBe('About Monolith Sports Ltd');
    // the default name, or none, changes nothing
    expect(withName('About Monolith Sports', DEFAULT_COMPANY)).toBe('About Monolith Sports');
    expect(withName('About Monolith Sports', '')).toBe('About Monolith Sports');
  });

  it('names the company in an email as Settings does: subject, html (escaped) and plain text', () => {
    const mail = { to: 'buyer@example.com', ...verifyEmail({ name: 'Ann', url: 'https://example.com/confirm' }) };
    expect(mail.html).toContain('Monolith Sports');
    const named = namedMail(mail, 'Smith & Co');
    expect(named.html).not.toContain('Monolith Sports');
    expect(named.html).toContain('Smith &amp; Co');
    expect(named.html).not.toContain('Smith & Co');
    expect(named.to).toBe('buyer@example.com');
    const plain = namedMail({ to: 'x@example.com', subject: 'News from Monolith Sports', html: '', text: 'Monolith Sports, sales team' }, 'Smith & Co');
    expect(plain.subject).toBe('News from Smith & Co');
    expect(plain.text).toBe('Smith & Co, sales team');
    // with the default name the email is left as it is
    expect(namedMail(mail, DEFAULT_COMPANY)).toBe(mail);
  });

  it('labels a new authenticator entry with the name it is given', () => {
    expect(otpauthUri('ABC', 'a@b.c')).toContain('issuer=Monolith%20Sports');
    expect(otpauthUri('ABC', 'a@b.c', 'Smith & Co')).toBe('otpauth://totp/Smith%20%26%20Co:a%40b.c?secret=ABC&issuer=Smith%20%26%20Co');
  });
});
