import fs from 'node:fs';

/* The staff sign-in's authenticator code works once: a code that opened one session cannot open another while it is
   still valid (checkOneTimeCode in src/lib/auth/step-up.ts). The test files each sign in, often within the same 30
   seconds, so each records the 30-second window it signed in with (a file beside the authenticator key, in the folder
   the tests run from) and the next one waits for a new window first: one attempt per sign-in, which keeps well inside
   the limit of 8 code attempts per 15 minutes. Should a code still be refused (the code page still opens afterwards
   instead of sending on to the dashboard), it waits for the next window and tries again. Not a test file itself: the
   test files import it.

   open(): GET /admin/mfa; send(html, code): submits its "Sign in" form; code(): the current code. */
const LAST = '.taste-skill/admin-signin-window.txt';
const windowNow = () => Math.floor(Date.now() / 30000);
const nextWindow = async () => { const w = windowNow(); while (windowNow() === w) await new Promise((res) => setTimeout(res, 250)); };

export async function signInWithCode({ open, send, code }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const page = await open();
    if (page.status !== 200) return; // past the second factor: the code page sends on to the dashboard
    const last = fs.existsSync(LAST) ? Number(fs.readFileSync(LAST, 'utf8')) : NaN;
    if (last === windowNow()) await nextWindow();
    const used = windowNow();
    await send(page.html, code());
    fs.mkdirSync('.taste-skill', { recursive: true });
    fs.writeFileSync(LAST, String(used));
    if ((await open()).status !== 200) return;
    await nextWindow();
  }
  throw new Error('the authenticator code was refused three times in a row');
}
