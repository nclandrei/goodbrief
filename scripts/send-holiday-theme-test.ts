#!/usr/bin/env npx tsx

// Renders an existing draft in holiday looks and either writes local previews
// (--output <dir>) or sends one [TEST] email per theme to TEST_EMAIL, falling
// back to the Amp account email. The theme's images travel as inline
// attachments, so tests work before they are live on goodbrief.ro; once they
// are, --hosted loads them from the site the way subscribers will. The draft and
// its delivery lock are never modified; apply-theme --holiday stores a look on it.

import 'dotenv/config';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { Resend } from 'resend';
import type { NewsletterDraft, NewsletterTheme } from './types.js';
import { resolveProjectRoot } from './lib/project-root.js';
import { buildNewsletterEmail } from './lib/newsletter-email.js';
import { getHolidayAssets, getHolidayTheme, HOLIDAY_SCENE_IDS } from './lib/holiday-themes.js';
import { buildResendEmailIdempotencyKey, sendResendEmailWithRetry } from './lib/resend-email.js';

const ROOT_DIR = resolveProjectRoot(import.meta.url);
const CONTENT_TYPES: Record<string, string> = { '.gif': 'image/gif', '.jpg': 'image/jpeg', '.png': 'image/png' };

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} needs a value`);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const week = option(args, '--week');
  if (!week || !/^\d{4}-W\d{2}$/.test(week)) {
    throw new Error('Use --week YYYY-WXX [--theme all|<id>[,<id>]] [--output <dir> | --hosted]');
  }
  const themeArg = option(args, '--theme') ?? 'all';
  const themes = (themeArg === 'all' ? [...HOLIDAY_SCENE_IDS] : themeArg.split(',')).map(getHolidayTheme);
  const draft = JSON.parse(readFileSync(join(ROOT_DIR, 'data', 'drafts', `${week}.json`), 'utf8')) as NewsletterDraft;
  const assetsOf = (theme: NewsletterTheme) =>
    getHolidayAssets(theme.id).map(asset => ({ ...asset, file: join(ROOT_DIR, 'public', asset.path) }));

  const output = option(args, '--output');
  if (output) {
    // Previews tolerate a missing header GIF, because the GIF is rendered from these previews.
    const dir = resolve(output);
    for (const theme of themes) {
      let { html } = buildNewsletterEmail({ ...draft, theme });
      for (const asset of assetsOf(theme)) {
        html = html.split(asset.url).join(asset.path);
        if (!existsSync(asset.file)) continue;
        mkdirSync(dirname(join(dir, asset.path)), { recursive: true });
        copyFileSync(asset.file, join(dir, asset.path));
      }
      writeFileSync(join(dir, `${theme.id}.html`), html);
      console.log(`Preview written to ${join(dir, `${theme.id}.html`)}`);
    }
    return;
  }

  const hosted = args.includes('--hosted');
  for (const theme of themes) {
    for (const asset of assetsOf(theme)) {
      if (!existsSync(asset.file)) throw new Error(`Missing holiday image ${asset.file}`);
    }
  }

  const apiKey = process.env.RESEND_API_KEY;
  const recipients = (process.env.TEST_EMAIL || process.env.AMP_USER_EMAIL || '')
    .split(',').map(email => email.trim()).filter(Boolean);
  if (!apiKey || recipients.length === 0) {
    throw new Error('RESEND_API_KEY and TEST_EMAIL (or the Amp account email) are required');
  }
  const resend = new Resend(apiKey);
  for (const theme of themes) {
    const email = buildNewsletterEmail({ ...draft, theme });
    let html = email.html;
    const attachments = [];
    if (!hosted) {
      for (const asset of assetsOf(theme)) {
        const filename = basename(asset.file);
        const contentId = `gb-${theme.id}-${filename.replace(/\W/g, '-')}`;
        html = html.split(asset.url).join(`cid:${contentId}`);
        attachments.push({ filename, content: readFileSync(asset.file), contentType: CONTENT_TYPES[extname(filename)], contentId });
      }
    }
    const payload = {
      from: 'Good Brief <buna@goodbrief.ro>',
      replyTo: 'hello@goodbrief.ro',
      to: recipients,
      subject: `[TEST] ${email.subject} · ${theme.name}`,
      html,
      attachments,
    };
    // The idempotency key makes retries and accidental reruns return the original send.
    const result = await sendResendEmailWithRetry(resend.emails.send.bind(resend.emails), payload, {
      idempotencyKey: buildResendEmailIdempotencyKey(`theme-test-${week}-${theme.id}`, payload),
    });
    console.log(`${theme.id}: test email accepted by Resend (${result.id})`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
