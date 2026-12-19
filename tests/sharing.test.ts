import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNewsletterEmail } from '../scripts/lib/newsletter-email.js';
import { getIssuePublicationInfo } from '../scripts/lib/newsletter-week.js';
import { issuePath, signupBlobs } from '../src/lib/sharing.js';
import { onRequest } from '../functions/r/[week]/[channel].js';
import type { NewsletterDraft, NewsletterTheme } from '../scripts/types.js';

function draft(weekId: string, theme?: NewsletterTheme): NewsletterDraft {
  return {
    weekId,
    generatedAt: '2026-12-12T10:00:00.000Z',
    selected: [{ id: 'a', sourceName: 'Sursă', title: 'Titlu', url: 'https://example.com/a', summary: 'Rezumat.', category: 'wins' }],
    reserves: [],
    discarded: 0,
    totalProcessed: 1,
    wrapperCopy: { greeting: 'Bună!', intro: 'Intro.', signOff: 'Pe curând.', shortSummary: 'Rezumat.' },
    theme,
  } as unknown as NewsletterDraft;
}

const theme: NewsletterTheme = {
  id: 'iarna',
  name: 'Iarnă',
  garland: '❄ ❄ ❄',
  closing: 'Sărbători frumoase!',
  header: { url: 'https://goodbrief.ro/email/themes/iarna.gif', alt: 'Iarnă', width: 600, height: 200, placeholderColor: '#123456' },
  palette: { page: '#fafafa', accent: '#b22234', band: '#eeeeee', bandText: '#333333' },
} as NewsletterTheme;

test('editions from W51 put one tinted share card between the stories and one after the sign-off; earlier ones carry none', () => {
  // 1 local hero, 4 wins, 3 green, 2 quick hits: the break nearest the middle (story 5 of 10) is after Wins.
  const counts = { 'local-heroes': 1, wins: 4, 'green-stuff': 3, 'quick-hits': 2 };
  const selected = Object.entries(counts).flatMap(([category, count]) =>
    Array.from({ length: count }, (_, i) => ({ id: `${category}-${i}`, sourceName: 'Sursă', title: `${category} ${i}`, url: 'https://example.com/a', summary: 'Rezumat.', category }))
  );
  const html = buildNewsletterEmail({ ...draft('2026-W51', theme), selected } as NewsletterDraft).html;

  const middle = html.indexOf('/r/2026-W51/middle');
  assert.ok(html.lastIndexOf('wins 3') < middle && middle < html.indexOf('GREEN STUFF'), 'the middle card sits between Wins and Green Stuff');
  const ending = html.slice(html.indexOf('<!-- Sign-off -->'));
  assert.match(ending, /^[\s\S]*Pe curând\.[\s\S]*\/r\/2026-W51\/end[\s\S]*\/r\/2026-W51\/forward[\s\S]*Dezabonare</);
  for (const channel of ['middle', 'end']) {
    assert.equal(html.split(`/r/2026-W51/${channel}"`).length - 1, 1, channel);
    assert.match(html, new RegExp(`bgcolor="#b22234"[^>]*>\\s*<a href="https://goodbrief\\.ro/r/2026-W51/${channel}"[^>]*>Trimite-l unui prieten<`));
  }
  assert.doesNotMatch(html, /#3d5f46/, 'a themed edition must not fall back to the default green');
  assert.doesNotMatch(html, /Distribuie|poveste bună|hello@goodbrief\.ro|Unsubscribe/);

  // A one-section edition has no break to put a card in, so only the closing card remains.
  assert.doesNotMatch(buildNewsletterEmail(draft('2026-W51', theme)).html, /\/middle"/);
  assert.doesNotMatch(buildNewsletterEmail(draft('2026-W50')).html, /\/r\/|Trimite-l/);
});

test('a shared link points at the archive page publish-issue writes for that week', () => {
  for (const week of ['2026-W01', '2026-W49', '2026-W53', '2027-W01']) {
    const { filename } = getIssuePublicationInfo('/', week);
    assert.equal(issuePath(week), `/issues/${filename.replace(/\.md$/, '')}/`);
  }
});

async function click(week: string, channel: string, publishedPaths: string[] = [], userAgent = 'Mozilla/5.0 (iPhone)') {
  const points: AnalyticsEngineDataPoint[] = [];
  const response = await onRequest({
    request: new Request(`https://goodbrief.ro/r/${week}/${channel}`, { headers: { 'User-Agent': userAgent } }),
    params: { week, channel },
    env: {
      ASSETS: { fetch: async (url: URL) => new Response(null, { status: publishedPaths.includes(new URL(url).pathname) ? 200 : 404 }) },
      SHARING: { writeDataPoint: (point: AnalyticsEngineDataPoint) => points.push(point) },
    },
  } as never);
  return { location: response.headers.get('Location'), status: response.status, points };
}

test('the redirect counts each click by edition and channel and sends it to the right page', async () => {
  const share = await click('2026-W49', 'end');
  assert.equal(share.location, 'https://goodbrief.ro/distribuie?editia=2026-W49');
  assert.deepEqual(share.points[0].blobs, ['email_click', '2026-W49', 'end', '', 'human']);

  const forward = await click('2026-W49', 'forward');
  assert.equal(forward.location, 'https://goodbrief.ro/?utm_source=forward&utm_medium=email&utm_campaign=2026-W49#subscribe');

  const published = await click('2026-W49', 'whatsapp', ['/issues/2026-12-07-issue/']);
  assert.equal(published.location, 'https://goodbrief.ro/issues/2026-12-07-issue/?utm_source=whatsapp&utm_medium=share&utm_campaign=2026-W49');
  assert.deepEqual(published.points[0].blobs, ['shared_visit', '2026-W49', 'whatsapp', '', 'human']);

  const beforeArchive = await click('2026-W51', 'link');
  assert.equal(beforeArchive.location, 'https://goodbrief.ro/?utm_source=link&utm_medium=share&utm_campaign=2026-W51');

  const preview = await click('2026-W49', 'whatsapp', [], 'WhatsApp/2.23.20.0');
  assert.equal(preview.points[0].blobs?.[4], 'bot');

  const junk = await click('2026-W99', 'end');
  assert.equal(junk.location, 'https://goodbrief.ro/');
  assert.equal(junk.points.length, 0);
});

test('signup sources keep only known channels, a valid week and a bare referrer host', () => {
  assert.deepEqual(signupBlobs({ utmSource: 'whatsapp', utmMedium: 'share', utmCampaign: '2026-W49', referrer: '' }), ['signup', '2026-W49', 'whatsapp', '', 'human']);
  assert.deepEqual(signupBlobs({ utmSource: '', referrer: 'www.Reddit.com' }), ['signup', '', 'direct', 'reddit.com', 'human']);
  assert.deepEqual(signupBlobs({ utmSource: 'ana@example.com', utmCampaign: 'x', referrer: 'evil host/?q=ana@example.com' }), ['signup', '', 'other', '', 'human']);
  assert.deepEqual(signupBlobs({ referrer: 'goodbrief.ro' }), ['signup', '', 'direct', '', 'human']);
  assert.deepEqual(signupBlobs(undefined), ['signup', '', 'direct', '', 'human']);
});
