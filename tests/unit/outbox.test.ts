import { describe, it, expect } from 'vitest';
import { keptCopy, LINK_REMOVED } from '@/lib/email/send';
import { verifyEmail, resetEmail, statusUpdate } from '@/lib/email/templates';

/* The outbox copy of an email (Admin > Outbox, which sales staff can open): where emails are really sent, a customer's
   confirmation or reset link is not kept, so no one with outbox access can use it. */
describe('the outbox copy of an email', () => {
  const url = 'https://www.example.com/en/account/reset?token=abc_DEF-123&x=1';
  const mail = { to: 'buyer@example.com', ...resetEmail({ name: 'Buyer', url }) };

  it('keeps the link where nothing is sent (this computer, a test copy): the outbox is then the only copy', () => {
    const copy = keptCopy(mail, false);
    expect(copy.text).toContain(url);
    expect(copy.html).toContain('token=abc_DEF-123');
  });

  it('hides the link, in the HTML and the text, where an email service sends it', () => {
    const copy = keptCopy(mail, true);
    expect(copy.text).not.toContain('abc_DEF-123');
    expect(copy.html).not.toContain('abc_DEF-123');
    expect(copy.text).toContain(LINK_REMOVED);
    expect(copy.html).toContain(LINK_REMOVED);
    // the message itself is still readable
    expect(copy.html).toContain('Choose a new password');
  });

  it('does the same for the email confirmation, and leaves emails without a secret link as they are', () => {
    const verify = { to: 'b@example.com', ...verifyEmail({ name: 'B', url: 'https://www.example.com/en/account/verify/tok_123456789012345' }) };
    expect(keptCopy(verify, true).html).not.toContain('tok_123456789012345');
    const status = { to: 'b@example.com', ...statusUpdate({ reference: 'MS-1', contactName: 'B', status: 'Shipped', note: '', locale: 'en' }) };
    expect(keptCopy(status, true)).toEqual({ html: status.html, text: status.text });
  });
});
