import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { RawArticle } from '../types.js';

// RSS links are untrusted. In particular, the Agerpres feed runs on a third-party host.
const publishers: Record<string, string[]> = {
  agerpres: ['agerpres.ro'], mediafax: ['www.mediafax.ro', 'comunicate.mediafax.ro'],
  biziday: ['www.biziday.ro'], 'dw-romania': ['www.dw.com'], 'europa-libera': ['romania.europalibera.org'],
  republica: ['republica.ro'], stirileprotv: ['stirileprotv.ro'], economedia: ['economedia.ro'],
  edupedu: ['www.edupedu.ro'], 'startup-ro': ['start-up.ro'], startupcafe: ['startupcafe.ro'],
};

export function needsExcerpt(article: RawArticle): boolean {
  const summary = article.summary.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s+/gi, ' ').trim();
  return summary.length < 60 || summary.toLowerCase() === article.title.trim().toLowerCase();
}

function matchesArticle(url: URL, link: string): boolean {
  const target = new URL(link, url);
  return target.origin === url.origin && target.pathname.replace(/\/$/, '') === url.pathname.replace(/\/$/, '') &&
    target.search === url.search;
}

// Prefer known article containers over menus, recommendations and copyright notices.
function extractBody(html: string, url: URL): string {
  let best = '', longest = 0, lead = '', body = '';
  function visit(node: DefaultTreeAdapterTypes.Node): string {
    if (node.nodeName === '#text' && 'value' in node) return node.value;
    if (!('childNodes' in node) || ['script', 'style', 'aside', 'nav', 'footer', 'form', 'noscript', 'svg', 'template'].includes(node.nodeName)) return '';
    const classes = 'attrs' in node ? node.attrs.find(a => a.name === 'class')?.value.split(/\s+/) ?? [] : [];
    if (classes.includes('ai-summary')) return '';
    if ('tagName' in node && node.tagName === 'link' && node.attrs.some(a => a.name === 'rel' && a.value === 'canonical')) {
      const href = node.attrs.find(a => a.name === 'href')?.value;
      if (href && !matchesArticle(url, href)) throw new Error('Publisher canonical URL differs from article');
    }
    const parts = node.childNodes.map(visit);
    const text = parts.join('');
    if (url.hostname === 'agerpres.ro' && classes.includes('mx-auto') && classes.includes('pt-3') && !body) body = text;
    if (url.hostname === 'stirileprotv.ro') {
      if (classes.includes('article-content__lead')) lead = text;
      if (classes.includes('article-text')) body = text;
    }
    const paragraphs = parts.filter((_, i) => ['p', 'blockquote'].includes(node.childNodes[i].nodeName));
    const weight = paragraphs.join(' ').replace(/\s+/g, ' ').trim().length;
    if (weight > longest) {
      longest = weight;
      best = text;
    }
    return ['p', 'br', 'div', 'li', 'blockquote', 'h2', 'h3'].includes(node.nodeName) ? ` ${text} ` : text;
  }
  visit(parse(html));
  const text = (['agerpres.ro', 'stirileprotv.ro'].includes(url.hostname) ? `${lead} ${body}` : best).replace(/\s+/g, ' ').trim();
  if (text.length < 100) throw new Error('No usable article body');
  return text;
}

async function request(url: URL): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000), redirect: 'error',
    headers: { 'User-Agent': 'GoodBrief/1.0 (+https://goodbrief.ro)' },
  });
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Error(`Publisher HTTP ${response.status}`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString('utf8');
    size += value.byteLength;
    if (size > 4 * 1024 * 1024) {
      await reader.cancel();
      throw new Error('Publisher response exceeds 4 MiB');
    }
    chunks.push(value);
  }
}

export async function publisherBody(article: RawArticle): Promise<string> {
  const url = new URL(article.url);
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !Object.hasOwn(publishers, article.sourceId) || !publishers[article.sourceId].includes(url.hostname)) throw new Error('Unrecognized publisher URL');
  try {
    return extractBody(await request(url), url);
  } catch (error) {
    if (!['edupedu', 'economedia', 'mediafax', 'biziday'].includes(article.sourceId)) throw error;
    const api = new URL('/wp-json/wp/v2/posts', url);
    api.searchParams.set('slug', url.pathname.split('/').filter(Boolean).at(-1) ?? '');
    api.searchParams.set('_fields', 'link,content');
    const posts = JSON.parse(await request(api));
    const post = posts.find((p: { link: string }) => p.link && matchesArticle(url, p.link));
    if (!post?.content?.rendered) throw error;
    return extractBody(post.content.rendered, url);
  }
}

export type Supplement = { excerpt: string } | { error: string };

export async function fillExcerpts(articles: RawArticle[], eligible: number[]): Promise<Record<number, Supplement>> {
  const pending = eligible.filter(index => needsExcerpt(articles[index]));
  const result: Record<number, Supplement> = {};
  // A failed publisher must not hold up grading for the whole morning.
  const deadline = Date.now() + 5 * 60_000;
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let index; (index = pending.shift()) !== undefined;) {
      try {
        if (Date.now() >= deadline) throw new Error('Excerpt retrieval deadline exceeded');
        const text = await publisherBody(articles[index]);
        result[index] = { excerpt: text.length <= 800 ? text : text.slice(0, 800).replace(/\s+\S*$/, '') + '…' };
      } catch (error) {
        result[index] = { error: error instanceof Error ? error.message : String(error) };
      }
    }
  }));
  return result;
}
