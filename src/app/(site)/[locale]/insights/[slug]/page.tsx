import { notFound } from 'next/navigation';
import { localeFrom, getText } from '@/lib/i18n/server';
import { companyName, getArticle } from '@/lib/data';
import { pageMeta, jsonLd, siteUrl } from '@/lib/seo';
import { withName } from '@/lib/brand';
import { PageShell } from '@/components/site/PageShell';
import { RichText, pageHeadings } from '@/components/site/RichText';
import { PageIndex } from '@/components/site/PageIndex';
import { longDate, shortLine } from '@/lib/text';

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props) {
  const locale = await localeFrom(params);
  const { slug } = await params;
  const a = await getArticle(slug);
  if (!a) return {};
  return pageMeta({ locale, path: `/insights/${slug}`, title: `${a.seoTitle || a.title} | Monolith Sports`, description: a.seoDescription || a.summary, type: 'article' });
}

export default async function Article({ params }: Props) {
  const locale = await localeFrom(params);
  const { slug } = await params;
  const a = await getArticle(slug);
  if (!a) notFound();
  // three headings or more: listed in the article's right column on a computer (PageIndex); the article is English,
  // the list's name is in the page's language
  const tx = await getText(locale);
  const heads = pageHeadings(a.body);
  const index = heads.length >= 3;
  const company = await companyName();
  const ld = {
    '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.summary,
    datePublished: a.publishedAt?.toISOString(), dateModified: a.updatedAt.toISOString(),
    author: { '@type': 'Organization', name: withName(a.author || company, company) }, publisher: { '@type': 'Organization', name: company },
    mainEntityOfPage: `${siteUrl()}/${locale}/insights/${slug}`,
  };
  return (
    <PageShell locale={locale} crumbs={[{ name: 'Insights', path: '/insights' }, { name: a.title, path: `/insights/${slug}` }]} enter="content">
      <article className={index ? 'block has-toc' : 'block'} lang={locale === 'en' ? undefined : 'en'}>
        <header className="page-head">
          <h1>{a.title}</h1>
          <p>{shortLine(a.summary)}</p>
          <p className="t-small muted">{/* an article by the company (its default name as author) names it as Settings does now */}{[withName(a.author, company), longDate(a.publishedAt)].filter(Boolean).join(', ')}</p>
        </header>
        <RichText body={a.body} locale={locale} anchors={index} />
        {index ? <PageIndex label={tx('On this page')} lang={locale === 'en' ? undefined : locale} items={heads} /> : null}
      </article>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />
    </PageShell>
  );
}
