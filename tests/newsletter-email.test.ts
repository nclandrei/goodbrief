import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNewsletterEmail } from '../scripts/lib/newsletter-email.js';
import {
  MAX_SENDABLE_ARTICLE_COUNT,
  TARGET_SELECTED_ARTICLE_COUNT,
} from '../scripts/lib/newsletter-policy.js';
import type { NewsletterDraft, ProcessedArticle } from '../scripts/types.js';
import { getHolidayTheme, HOLIDAY_SCENE_IDS } from '../scripts/lib/holiday-themes.js';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC_DIR = new URL('../public/', import.meta.url).pathname;

function makeArticle(index: number): ProcessedArticle {
  return {
    id: `article-${index}`,
    sourceId: 'source',
    sourceName: 'Source',
    originalTitle: `Titlu sursă ${index}`,
    title: `Titlu editorial ${index}`,
    url: `https://example.com/article-${index}`,
    summary: `Rezumat ${index}.`,
    positivity: 80,
    impact: 70,
    category: index % 2 === 0 ? 'wins' : 'local-heroes',
    publishedAt: '2099-12-10T10:00:00.000Z',
    processedAt: '2099-12-12T10:00:00.000Z',
  } as ProcessedArticle;
}

function makeDraft(selectedCount: number): NewsletterDraft {
  return {
    weekId: '2099-W50',
    generatedAt: '2099-12-12T10:00:00.000Z',
    selected: Array.from({ length: selectedCount }, (_, i) => makeArticle(i + 1)),
    reserves: [],
    discarded: 0,
    totalProcessed: selectedCount,
    wrapperCopy: {
      greeting: 'Bună dimineața!',
      intro: 'Intro.',
      signOff: 'Pe curând.',
      shortSummary: 'Rezumat.',
    },
  } as NewsletterDraft;
}

test('an editor-extended selection renders every article up to the sendable cap', () => {
  assert.ok(MAX_SENDABLE_ARTICLE_COUNT > TARGET_SELECTED_ARTICLE_COUNT);

  const email = buildNewsletterEmail(makeDraft(MAX_SENDABLE_ARTICLE_COUNT));

  assert.equal(email.articles.length, MAX_SENDABLE_ARTICLE_COUNT);
  assert.match(email.html, new RegExp(`${MAX_SENDABLE_ARTICLE_COUNT} știri, sub 5 minute`));
  assert.match(email.html, /Titlu editorial 11/);
  assert.match(email.html, new RegExp(`Titlu editorial ${MAX_SENDABLE_ARTICLE_COUNT}`));
});

test('an edition can lead with Green Stuff without changing default order or its stories', () => {
  const draft = makeDraft(7);
  draft.selected[1].category = 'green-stuff';
  draft.selected[3].category = 'quick-hits';
  const original = buildNewsletterEmail(draft);
  const reordered = buildNewsletterEmail({ ...draft, firstSection: 'green-stuff' });
  const headings = (html: string) => [...html.matchAll(/<h2\b[^>]*>\s*([^<]+)<\/h2>/g)].map(match => match[1].trim());

  assert.deepEqual(headings(original.html), ['🌱 LOCAL HEROES', '🏆 WINS', '💚 GREEN STUFF', '✨ QUICK HITS']);
  assert.deepEqual(headings(reordered.html), ['💚 GREEN STUFF', '🌱 LOCAL HEROES', '🏆 WINS', '✨ QUICK HITS']);
  assert.deepEqual(reordered.articles, original.articles);
  assert.notEqual(reordered.deliverySha256, original.deliverySha256);
  assert.throws(() => buildNewsletterEmail({ ...draft, firstSection: 'invalid' as never }), /Unsupported first newsletter section/);
});

test('selections beyond the sendable cap are truncated in draft order', () => {
  const email = buildNewsletterEmail(makeDraft(MAX_SENDABLE_ARTICLE_COUNT + 1));

  assert.equal(email.articles.length, MAX_SENDABLE_ARTICLE_COUNT);
  assert.equal(email.articles[0]?.id, 'article-1');
  assert.doesNotMatch(
    email.html,
    new RegExp(`Titlu editorial ${MAX_SENDABLE_ARTICLE_COUNT + 1}\\b`)
  );
});

const theme = {
  id: 'roata-de-foc',
  name: 'Roata de foc',
  header: { url: 'https://goodbrief.ro/email/themes/2099-W50/roata-de-foc-0123abcd.gif', alt: 'Roata "GB" coboară dealul', width: 600, height: 400, placeholderColor: '#5d4b44' },
  palette: { page: '#f6ecdd', accent: '#9c2f12', band: '#1d1a3a', bandText: '#f8d9a0' },
  garland: '✦ ✧ ✦',
};

test('a chosen theme restyles the delivered email and changes its delivery hash', () => {
  const draft = makeDraft(TARGET_SELECTED_ARTICLE_COUNT);
  const plain = buildNewsletterEmail(draft);
  const themed = buildNewsletterEmail({ ...draft, theme });
  assert.notEqual(themed.deliverySha256, plain.deliverySha256);
  assert.equal(buildNewsletterEmail({ ...draft, theme }).deliverySha256, themed.deliverySha256);
  assert.match(themed.html, /✦ ✧ ✦[\s\S]*Bună dimineața!/);
  assert.match(themed.html, /<img src="https:\/\/goodbrief\.ro\/email\/themes\/2099-W50\/roata-de-foc-0123abcd\.gif" alt="Roata &quot;GB&quot; coboară dealul" width="600" height="400"/);
  assert.doesNotMatch(themed.html, /logo\.png|#3d5f46|#f5f1eb/);
  assert.match(themed.html, /<h2 style="[^"]*color: #9c2f12;/);
  // The edition's sign-off is the only wish: the themed footer opens straight on the subscribe link.
  assert.match(themed.html, /background-color: #1d1a3a; border-radius: 0 0 8px 8px;">\s*<p style="margin: 0 0 6px 0; font-size: 13px; color: #f8d9a0;[^"]*">\s*Primit de la un prieten\?/);
  assert.match(plain.html, /logo\.png/);
});

test('from W52 the newsletter goes straight from the artwork or logo to the greeting', () => {
  const draft = makeDraft(TARGET_SELECTED_ARTICLE_COUNT);
  for (const look of [undefined, theme, getHolidayTheme('new-year')]) {
    const render = (weekId: string) => buildNewsletterEmail({ ...draft, weekId, theme: look }).html;
    assert.match(render('2026-W51'), /Vești bune din România/);
    assert.doesNotMatch(render('2026-W52'), /Vești bune din România/);
    assert.doesNotMatch(render('2027-W01'), /Vești bune din România/);
  }
});

test('a theme must use an image hosted on goodbrief.ro and valid colours', () => {
  const draft = makeDraft(TARGET_SELECTED_ARTICLE_COUNT);
  assert.throws(() => buildNewsletterEmail({ ...draft, theme: { ...theme, header: { ...theme.header, url: 'https://example.com/x.gif' } } }), /goodbrief\.ro\/email\/themes/);
  assert.throws(() => buildNewsletterEmail({ ...draft, theme: { ...theme, palette: { ...theme.palette, accent: 'red' } } }), /invalid colour/);
});

test('a holiday look animates its header where CSS runs and falls back to its GIF elsewhere', () => {
  const draft = makeDraft(TARGET_SELECTED_ARTICLE_COUNT);
  const christmas = buildNewsletterEmail({ ...draft, theme: getHolidayTheme('mos-craciun') });
  assert.doesNotMatch(christmas.html, /logo\.png/);
  // The edition's sign-off is the only wish: the footer band opens straight on the subscribe link.
  assert.match(christmas.html, /background-color: #22306e; border-radius: 0 0 8px 8px;">\s*<p style="margin: 0 0 6px 0; font-size: 13px;[^"]*">\s*Primit de la un prieten\?/);

  // Gmail and Outlook drop the @supports block: the GIF must show and the scene and particles must stay hidden.
  assert.match(christmas.html, /<img class="gb-gif" src="https:\/\/goodbrief\.ro\/email\/themes\/holiday\/mos-craciun\/header\.gif"/);
  assert.match(christmas.html, /<div class="gb-hero" style="display: none;">/);
  const particles = [...christmas.html.matchAll(/<i class="gb-f[^"]*"[^>]*>/g)].map(match => match[0]);
  assert.ok(particles.length > 10);
  for (const particle of particles) assert.match(particle, /style="display: none;"/);
  // Santa, the sleigh and GB travel inside the email, so the scene never starts with pieces still downloading;
  // only the backdrop and the Gmail GIF come from the site. The New Year look does the same for GB and its pompom.
  assert.ok((christmas.html.match(/src="data:image\/png;base64,/g) ?? []).length >= 5);
  for (const id of ['mos-craciun', 'new-year']) {
    const { html } = buildNewsletterEmail({ ...draft, theme: getHolidayTheme(id) });
    assert.deepEqual([...new Set(html.match(/https:\/\/goodbrief\.ro\/email\/[^"' )]+/g))].sort(), [
      `https://goodbrief.ro/email/themes/holiday/${id}/backdrop.jpg`,
      `https://goodbrief.ro/email/themes/holiday/${id}/header.gif`,
    ]);
  }
  // Gmail clips emails over 102 KB, hiding the unsubscribe link; editions run up to about 16 KB without a look.
  assert.ok(christmas.html.length - buildNewsletterEmail(draft).html.length < 72_000);

  for (const id of HOLIDAY_SCENE_IDS) {
    const { html } = buildNewsletterEmail({ ...draft, theme: getHolidayTheme(id) });
    const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
    const supports = style.indexOf('@supports');
    assert.ok(supports > -1 && supports < style.indexOf('display:block!important') && supports < style.indexOf('.gb-gif{display:none'));
    // Animating layout properties would re-lay out the whole email on every frame.
    const keyframes = [...style.matchAll(/@keyframes[^{]*\{((?:[^{}]*\{[^}]*\})*)\}/g)].map(match => match[1]).join('');
    assert.ok(keyframes.includes('transform'), id);
    assert.doesNotMatch(keyframes, /\b(top|left|right|bottom|margin[a-z-]*|width|height)\s*:/, id);

    // Subscribers load the images from the site, so every one the email references must ship in public/.
    const images = [...new Set([...html.matchAll(/https:\/\/goodbrief\.ro\/(email\/[^"' )]+)/g)].map(match => match[1]))];
    assert.ok(images.length >= 2, id);
    for (const image of images) assert.ok(existsSync(join(PUBLIC_DIR, image)), `${id} references missing ${image}`);
    // Gmail shows only the GIF, so it keeps the same budget as a weekly theme's header.
    assert.ok(statSync(join(PUBLIC_DIR, 'email/themes/holiday', id, 'header.gif')).size <= 300_000, id);
  }

  // A scene paired with another scene's GIF would show Gmail readers a different look.
  assert.throws(() => buildNewsletterEmail({ ...draft, theme: { ...getHolidayTheme('new-year'), scene: 'first-snow' } }), /scene/);
});

test('the inbox description is the edition summary, never a theme ornament or falling snow', () => {
  const draft = makeDraft(TARGET_SELECTED_ARTICLE_COUNT);
  const firstText = (html: string) => html.slice(html.indexOf('<body')).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').trim();
  for (const look of [undefined, theme, getHolidayTheme('mos-craciun')]) {
    const { html } = buildNewsletterEmail({ ...draft, theme: look });
    assert.ok(firstText(html).startsWith('Rezumat.'), look?.id ?? 'standard');
    assert.match(html, /<div style="display: none;[^"]*">Rezumat\./, look?.id ?? 'standard');
  }
});
