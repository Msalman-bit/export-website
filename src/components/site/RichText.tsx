import React from 'react';
import { QuoteIcon } from './QuoteIcon';
import type { Tx } from '@/lib/i18n/tx';

/* Renders the CMS's small text format as elements (never as raw HTML, so page text cannot inject
   markup): "## " headings, blank-line paragraphs, "- " lists, [label](/path) links and one
   "[[cta:Label|/path]]" button line. Internal paths get the locale prefix.

   With tx, each block (the text between two blank lines) is shown in the page's language when it has a translation;
   a block without one stays English and its elements say so (lang="en"), so a page can be part translated. */

/** The only links page text may carry: https and mailto addresses, and the site's own paths (given the page's
    language). Anything else (javascript:, data:, plain http) is shown as text, without a link. */
function safeHref(url: string, locale: string): string | null {
  return /^(https:\/\/|mailto:)/.test(url) ? url : url.startsWith('/') ? `/${locale}${url === '/' ? '' : url}` : null;
}

function inline(text: string, locale: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const safe = safeHref(m[2], locale);
    out.push(safe ? <a key={`${key}-${i++}`} href={safe}>{m[1]}</a> : m[1]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/* ids a heading never takes: the page's own anchors (main#top, the footer's #contact) */
const TAKEN = new Set(['top', 'contact', 'main']);
/** The page's "## " headings as RichText shows them (translated where it translates), with the ids it gives them
    with anchors: the words in lower case without accents, joined by hyphens, numbered when two are the same. The
    "On this page" list (PageIndex.tsx) links to them. */
export function pageHeadings(body: string, tx?: Tx): { id: string; text: string; lang?: string }[] {
  const seen = new Map<string, number>();
  const out: { id: string; text: string; lang?: string }[] = [];
  for (const source of body.replace(/\r/g, '').split(/\n{2,}/)) {
    const block = tx ? tx(source) : source;
    for (const line of block.split('\n')) {
      if (!line.trim() || !line.startsWith('## ')) continue;
      const text = line.slice(3);
      let base = text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/, '') || 'part';
      if (TAKEN.has(base)) base += '-part';
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      out.push({ id: n === 1 ? base : `${base}-${n}`, text, lang: tx?.lang(source) });
    }
  }
  return out;
}

export function RichText({ body, locale, headingLevel = 2, tx, anchors = false }: { body: string; locale: string; headingLevel?: 2 | 3; tx?: Tx; anchors?: boolean }) {
  const blocks = body.replace(/\r/g, '').split(/\n{2,}/);
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const out: React.ReactNode[] = [];
  // with anchors, each heading takes the id pageHeadings gives it, in the same order
  const ids = anchors ? pageHeadings(body, tx).map((h) => h.id) : null;
  let nextId = 0;
  blocks.forEach((source, bi) => {
    const block = tx ? tx(source) : source;
    const lang = tx?.lang(source);
    const lines = block.split('\n').filter((l) => l.trim());
    let para: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (para.length) { out.push(<p key={`p${bi}-${out.length}`} lang={lang}>{inline(para.join(' '), locale, `p${bi}`)}</p>); para = []; }
      if (list.length) {
        // a list item shaped "term: explanation" sets its term in bold, so a list of definitions scans
        out.push(<ul key={`u${bi}-${out.length}`} lang={lang}>{list.map((li, i) => {
          const term = li.match(/^([^:[\]]{2,60}):\s+(.+)$/);
          return <li key={i}>{term ? <><strong>{term[1]}</strong>: {inline(term[2], locale, `l${bi}${i}`)}</> : inline(li, locale, `l${bi}${i}`)}</li>;
        })}</ul>);
        list = [];
      }
    };
    for (const line of lines) {
      const cta = line.match(/^\[\[cta:([^|\]]+)\|([^\]]+)\]\]$/);
      if (line.startsWith('## ')) { flush(); out.push(<H key={`h${bi}-${out.length}`} id={ids ? ids[nextId++] : undefined} lang={lang}>{line.slice(3)}</H>); }
      else if (cta) {
        flush();
        const url = safeHref(cta[2].trim(), locale);
        if (url) out.push(<div className="btn-row" key={`c${bi}`}><a className="btn btn--primary" href={url} lang={lang}>{cta[1]}{cta[2] === '/inquiry' ? <QuoteIcon /> : null}</a></div>);
      } else if (line.startsWith('- ')) { if (para.length) flush(); list.push(line.slice(2)); }
      else { if (list.length) flush(); para.push(line); }
    }
    flush();
  });
  return <div className="prose">{out}</div>;
}
