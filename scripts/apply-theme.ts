#!/usr/bin/env npx tsx

/**
 * Store the editor's chosen theme on a week's draft, or remove it.
 * The header image is copied under public/email/themes/<week>/ so Cloudflare Pages
 * serves it once pushed. A theme changes the delivered email, so approve the draft
 * (again) after applying it.
 *
 * Usage:
 *   npm run apply-theme -- --week 2026-W51 --themes <themes.json> --id <theme-id> --header <header.gif>
 *   npm run apply-theme -- --week 2026-W51 --holiday mos-craciun   (first-snow, mos-craciun or new-year)
 *   npm run apply-theme -- --week 2026-W51 --clear
 */

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getHolidayTheme } from './lib/holiday-themes.js';
import { validateNewsletterTheme } from './lib/newsletter-email.js';
import { resolveProjectRoot } from './lib/project-root.js';
import type { NewsletterDraft, NewsletterTheme } from './types.js';

const MAX_HEADER_BYTES = 300_000;
const MAX_FIRST_FRAME_BYTES = 100_000;

interface ProposedTheme {
  id: string;
  name: string;
  garland: string;
  closing: string;
  palette: NewsletterTheme['palette'];
  headerArt: { alt: string };
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} needs a value`);
  return value;
}

function main(): void {
  const args = process.argv.slice(2);
  const weekId = option(args, '--week');
  if (!weekId || !/^\d{4}-W\d{2}$/.test(weekId)) throw new Error('Use --week YYYY-WXX');
  const rootDir = resolveProjectRoot(import.meta.url);
  const draftPath = join(rootDir, 'data', 'drafts', `${weekId}.json`);
  if (!existsSync(draftPath)) throw new Error(`Draft not found at ${draftPath}`);
  const draft = JSON.parse(readFileSync(draftPath, 'utf8')) as NewsletterDraft;

  const holiday = option(args, '--holiday');
  if (args.includes('--clear')) {
    delete draft.theme;
  } else if (holiday) {
    // Holiday looks already ship their images in public/email/themes/holiday/.
    draft.theme = getHolidayTheme(holiday);
  } else {
    const themesPath = option(args, '--themes');
    const id = option(args, '--id');
    const headerPath = option(args, '--header');
    if (!themesPath || !id || !headerPath) throw new Error('Use --themes <themes.json> --id <theme-id> --header <header.gif>, --holiday <id>, or --clear');
    const proposal = JSON.parse(readFileSync(themesPath, 'utf8')) as { weekId: string; themes: ProposedTheme[] };
    if (proposal.weekId !== weekId) throw new Error(`${themesPath} proposes themes for ${proposal.weekId}, not ${weekId}`);
    const chosen = proposal.themes.find(theme => theme.id === id);
    if (!chosen) throw new Error(`No theme ${id} in ${themesPath}; choose one of ${proposal.themes.map(theme => theme.id).join(', ')}`);

    const header = readFileSync(headerPath);
    if (header.subarray(0, 3).toString('ascii') !== 'GIF') throw new Error(`${headerPath} is not a GIF`);
    if (header.length > MAX_HEADER_BYTES) throw new Error(`${headerPath} is ${header.length} bytes; the header budget is ${MAX_HEADER_BYTES}. Rebuild it with build-header.mjs.`);
    // build-header.mjs writes the first-frame size and placeholder colour next to the GIF.
    const report = existsSync(`${headerPath}.json`) ? JSON.parse(readFileSync(`${headerPath}.json`, 'utf8')) : undefined;
    if (!report) throw new Error(`Missing ${headerPath}.json; build the header with build-header.mjs`);
    if (report.firstFrameBytes > MAX_FIRST_FRAME_BYTES) throw new Error(`First frame is ${report.firstFrameBytes} bytes; the budget is ${MAX_FIRST_FRAME_BYTES}`);

    // A content hash in the name keeps mail clients from showing a cached older header.
    const name = `${id}-${createHash('sha256').update(header).digest('hex').slice(0, 8)}.gif`;
    const publicDir = join(rootDir, 'public', 'email', 'themes', weekId);
    mkdirSync(publicDir, { recursive: true });
    copyFileSync(headerPath, join(publicDir, name));
    const width = 600;
    draft.theme = {
      id: chosen.id,
      name: chosen.name,
      header: {
        url: `https://goodbrief.ro/email/themes/${weekId}/${name}`,
        alt: chosen.headerArt.alt,
        width,
        height: Math.round((width * header.readUInt16LE(8)) / header.readUInt16LE(6)),
        placeholderColor: report.posterColor,
      },
      palette: chosen.palette,
      garland: chosen.garland,
      closing: chosen.closing,
    };
    validateNewsletterTheme(draft.theme);
    console.log(`Header copied to public/email/themes/${weekId}/${name}`);
  }

  writeFileSync(draftPath, `${JSON.stringify(draft, null, 2)}\n`);
  console.log(draft.theme ? `Draft ${weekId} now uses theme "${draft.theme.name}".` : `Draft ${weekId} now uses the standard look.`);
  if (draft.deliveryLock) {
    console.log('The draft was already approved; its delivery lock no longer matches. Run approve-draft again after the editor approves this look.');
  }
  console.log('Commit and push the draft and its header so goodbrief.ro serves the image before the Sunday send.');
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
