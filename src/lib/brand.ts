/* The company's name, set in Admin > Settings > Company name (settings.company.name; companyName() in data.ts reads it).

   Texts written in the code name the company by its default name, DEFAULT_COMPANY, and so do their translations
   (their key is the English, so they keep working whatever the name is). withName() puts the name from Settings in
   its place where a page, a page title, an email, a PDF or a passkey label is made, in every language at once.
   Page text in Admin > Content (About, FAQ, Privacy...) is the owner's own wording and is left as written; so are the
   logo files and the share picture, which carry the name drawn in. Pure: no imports, safe in client code. */

export const DEFAULT_COMPANY = 'Monolith Sports';

/** The longest company name Settings keeps. */
export const COMPANY_NAME_MAX = 80;

/** A name as typed, tidied: spaces collapsed, ends trimmed, cut to COMPANY_NAME_MAX. */
export function cleanCompanyName(raw: unknown): string {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, COMPANY_NAME_MAX);
}

/** The text with the default name replaced by `name` (the text unchanged while the name is the default). */
export function withName(text: string, name: string): string {
  return !name || name === DEFAULT_COMPANY ? text : text.split(DEFAULT_COMPANY).join(name);
}
