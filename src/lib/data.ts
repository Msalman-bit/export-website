import { and, asc, eq, ilike, inArray, isNull, or, sql, desc } from 'drizzle-orm';
import { getDb } from './db/client';
import * as s from './db/schema';
import { DEFAULT_SETTINGS } from './db/seed';
import { DEFAULT_COMPANY, cleanCompanyName } from './brand';
import { MARKETS } from './content/markets';
import { cached, publicDataChanged } from './public-cache';
import type { Tx } from './i18n/tx';

/* Read-side queries for the public site. Everything the public sees is filtered to published rows.
   The answers are kept in memory for a few minutes (public-cache.ts) and forgotten at every admin save that changes
   them. They are shared by every visitor: never change an object or list these functions return (copy it first).
   The admin reads what is stored now: readSettings and readMarkets. */

// in development a reworked function here must not answer from what its previous version kept
if (process.env.NODE_ENV !== 'production') publicDataChanged();

export type Settings = typeof DEFAULT_SETTINGS & {
  company: { name: string; salesEmail: string; replyNote: string };
  currencies: { enabled: string[]; default: string };
  quotation: { paymentTerms: string; incoterm: string; validityDays: number; footer: string };
  locales: { enabled: string[]; indexed: string[] };
  analytics: { ga4: string };
  newsletter: { enabled: boolean };
};

export function getSettings(): Promise<Settings> {
  return cached('settings', readSettings);
}

/** The company's name from Admin > Settings (the default while none is set); see lib/brand.ts. Kept in memory with
    the settings, forgotten when they change. */
export async function companyName(): Promise<string> {
  return cleanCompanyName((await getSettings()).company?.name) || DEFAULT_COMPANY;
}

/** The settings as stored at this moment, for the admin. */
export async function readSettings(): Promise<Settings> {
  const db = await getDb();
  const rows = await db.select().from(s.settings);
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  const st = out as Settings;
  if (process.env.GA4_MEASUREMENT_ID && !st.analytics.ga4) st.analytics = { ga4: process.env.GA4_MEASUREMENT_ID };
  return st;
}

export type Family = typeof s.categories.$inferSelect & { subs: (typeof s.categories.$inferSelect)[] };

/** The families the public sees: published, and only with their product types that hold at least one published
    product. A family left with no such type is left out everywhere (menus, catalogue, home page, sitemap, its own
    page), so an emptied family never shows as an empty shelf, even while its Published box is still ticked. */
export function getFamilies(): Promise<Family[]> {
  return cached('families', async () => {
    const db = await getDb();
    const [cats, stocked] = await Promise.all([
      db.select().from(s.categories).where(eq(s.categories.published, true)).orderBy(asc(s.categories.sortOrder)),
      db.selectDistinct({ id: s.products.categoryId }).from(s.products).where(eq(s.products.status, 'published')),
    ]);
    const hasProducts = new Set(stocked.map((r) => r.id));
    const parents = cats.filter((c) => !c.parentId);
    return parents
      .map((p) => ({ ...p, subs: cats.filter((c) => c.parentId === p.id && hasProducts.has(c.id)) }))
      .filter((f) => f.subs.length > 0);
  });
}

export async function getFamily(slug: string): Promise<Family | null> {
  const fams = await getFamilies();
  return fams.find((f) => f.slug === slug) ?? null;
}

export type ProductRow = typeof s.products.$inferSelect;
export type ProductCard = ProductRow & { subSlug: string; subName: string; familySlug: string };

export function getProductsInFamily(family: Family): Promise<ProductCard[]> {
  const subIds = family.subs.map((c) => c.id);
  return cached(`family-products:${family.id}:${subIds.join(',')}`, async () => {
    if (!subIds.length) return [];
    const db = await getDb();
    const rows = await db.select().from(s.products)
      .where(and(eq(s.products.status, 'published'), inArray(s.products.categoryId, subIds)))
      .orderBy(asc(s.products.sortOrder), asc(s.products.name));
    return rows.map((r) => {
      const sub = family.subs.find((c) => c.id === r.categoryId)!;
      return { ...r, subSlug: sub.slug, subName: sub.name, familySlug: family.slug };
    });
  });
}

export function getProduct(familySlug: string, productSlug: string) {
  return cached(`product:${familySlug}/${productSlug}`, async () => {
    const family = await getFamily(familySlug);
    if (!family) return null;
    const db = await getDb();
    const [product] = await db.select().from(s.products)
      .where(and(eq(s.products.slug, productSlug), eq(s.products.status, 'published'))).limit(1);
    if (!product) return null;
    const sub = family.subs.find((c) => c.id === product.categoryId);
    if (!sub) return null;
    const related = product.relatedIds.length
      ? await db.select().from(s.products).where(and(inArray(s.products.id, product.relatedIds), eq(s.products.status, 'published')))
      : [];
    return { family, sub, product, related: related.map((r) => ({ ...r, familySlug: family.slug })) };
  });
}

export async function getProductsByIds(ids: string[]) {
  if (!ids.length) return [];
  const db = await getDb();
  return db.select().from(s.products).where(and(inArray(s.products.id, ids), eq(s.products.status, 'published')));
}

/** Every published product with the slugs needed to link it (sitemap, search, studio). */
export function getAllProducts(): Promise<ProductCard[]> {
  return cached('all-products', async () => {
    const fams = await getFamilies();
    const out: ProductCard[] = [];
    for (const f of fams) out.push(...(await getProductsInFamily(f)));
    return out;
  });
}

/** With tx, a product's name, type and summary in the page's language count as well as the English ones. */
export async function searchProducts(q: string, limit = 24, tx?: Tx): Promise<ProductCard[]> {
  const term = q.trim().slice(0, 60);
  if (term.length < 2) return [];
  const all = await getAllProducts();
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  return all
    .map((p) => {
      const local = tx && tx.locale !== 'en' ? ` ${tx(p.name)} ${tx(p.subName)} ${tx(p.summary)}` : '';
      const hay = `${p.name} ${p.subName} ${p.summary} ${p.construction} ${p.sku}${local}`.toLowerCase();
      const names = `${p.name} ${tx && tx.locale !== 'en' ? tx(p.name) : ''}`.toLowerCase();
      const score = words.reduce((n, w) => n + (hay.includes(w) ? (names.includes(w) ? 3 : 1) : 0), 0);
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.p);
}

export function getPage(slug: string) {
  return cached(`page:${slug}`, async () => {
    const db = await getDb();
    const [page] = await db.select().from(s.pages).where(and(eq(s.pages.slug, slug), eq(s.pages.status, 'published'))).limit(1);
    return page ?? null;
  });
}

export function getPublishedPageSlugs(): Promise<ReadonlySet<string>> {
  return cached('page-slugs', async () => {
    const db = await getDb();
    const rows = await db.select({ slug: s.pages.slug }).from(s.pages).where(eq(s.pages.status, 'published'));
    return new Set(rows.map((r) => r.slug));
  });
}

export function getPublishedPages() {
  return cached('pages', async () => {
    const db = await getDb();
    return db.select({ slug: s.pages.slug, title: s.pages.title, section: s.pages.section, updatedAt: s.pages.updatedAt })
      .from(s.pages).where(eq(s.pages.status, 'published'));
  });
}

export function getArticles() {
  return cached('articles', async () => {
    const db = await getDb();
    return db.select().from(s.articles).where(eq(s.articles.status, 'published')).orderBy(desc(s.articles.publishedAt));
  });
}

export function getArticle(slug: string) {
  return cached(`article:${slug}`, async () => {
    const db = await getDb();
    const [a] = await db.select().from(s.articles).where(and(eq(s.articles.slug, slug), eq(s.articles.status, 'published'))).limit(1);
    return a ?? null;
  });
}

/** The markets on the list in content/markets.ts, with their status from the database. */
export function getMarkets() {
  return cached('markets', readMarkets);
}

/** The markets as stored at this moment, for the admin. */
export async function readMarkets() {
  const db = await getDb();
  return db.select().from(s.markets).where(inArray(s.markets.code, MARKETS.map((m) => m.code))).orderBy(asc(s.markets.region), asc(s.markets.name));
}

/** Facts the owner has entered AND marked verified; anything else is never shown publicly. */
export function getVerifiedFacts(): Promise<Record<string, string>> {
  return cached('facts', async () => {
    const db = await getDb();
    const rows = await db.select().from(s.facts).where(eq(s.facts.verified, true));
    return Object.fromEntries(rows.filter((r) => r.value.trim()).map((r) => [r.key, r.value.trim()]));
  });
}

export function getPublishedCertificates() {
  return cached('certificates', async () => {
    const db = await getDb();
    return db.select().from(s.certificates).where(and(eq(s.certificates.published, true), eq(s.certificates.verified, true)));
  });
}

export function getPublishedTestimonials() {
  return cached('testimonials', async () => {
    const db = await getDb();
    return db.select().from(s.testimonials)
      .where(and(eq(s.testimonials.published, true), eq(s.testimonials.verified, true), eq(s.testimonials.consentConfirmed, true)));
  });
}

export function getPublicDocuments() {
  return cached('documents', async () => {
    const db = await getDb();
    return db.select().from(s.documents).where(eq(s.documents.visibility, 'public'));
  });
}

export function getReviewedTranslations(locale: string): Promise<Record<string, string>> {
  return cached(`translations:${locale}`, async () => {
    const db = await getDb();
    const rows = await db.select().from(s.translations).where(and(eq(s.translations.locale, locale), eq(s.translations.status, 'reviewed')));
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  });
}

export { s, sql, eq, and, or, ilike, isNull, inArray, desc, asc };
