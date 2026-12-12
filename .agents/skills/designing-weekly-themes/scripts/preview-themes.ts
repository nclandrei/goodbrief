#!/usr/bin/env npx tsx
// Renders a draft's newsletter in each proposed theme, plus chooser.html: one email
// with all three themes and buttons that switch between them.
// Applying the editor's choice to the draft is scripts/apply-theme.ts.
// Usage: npx tsx preview-themes.ts <themes.json> <draft.json> <output-dir> [--art <id>=<header.gif>]... [--send]
// --send emails chooser.html once to the single editor (TEST_EMAIL, else the Amp account
// email), with the headers attached inline; a receipt in <output-dir> stops repeats.
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { Resend } from 'resend';
import { buildNewsletterEmail } from '../../../../scripts/lib/newsletter-email.js';
import { buildResendEmailIdempotencyKey, sendResendEmailWithRetry } from '../../../../scripts/lib/resend-email.js';
import type { NewsletterDraft } from '../../../../scripts/types.js';

interface Theme {
  id: string;
  name: string;
  hook: string;
  garland: string;
  closing: string;
  palette: { page: string; accent: string; band: string; bandText: string };
  headerArt: { alt: string };
}

const args = process.argv.slice(2);
const [themesPath, draftPath, outputDir] = args;
if (!themesPath || !draftPath || !outputDir) {
  console.error('Usage: npx tsx preview-themes.ts <themes.json> <draft.json> <output-dir> [--art <id>=<header.gif>]... [--send]');
  process.exit(1);
}
const art = new Map<string, string>();
for (let i = 3; i < args.length; i++) {
  if (args[i] === '--send') continue;
  const [id, path] = (args[i] === '--art' ? args[++i] ?? '' : '').split('=');
  if (!id || !path) throw new Error(`Unexpected argument ${args[i]}; use --art <id>=<header.gif>`);
  art.set(id, resolve(path));
}

const escape = (value: string) => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
const { weekId, themes } = JSON.parse(readFileSync(themesPath, 'utf8')) as { weekId: string; themes: Theme[] };
const draft = JSON.parse(readFileSync(draftPath, 'utf8')) as NewsletterDraft;
const plain = buildNewsletterEmail(draft).html;
const dir = resolve(outputDir);
mkdirSync(dir, { recursive: true });

// Fixed width and height reserve the header's space, and the cell shows the art's
// mean colour (from build-header.mjs) until the first frame arrives.
function headerImage(theme: Theme) {
  const image = art.get(theme.id);
  if (!image) return { src: 'https://goodbrief.ro/logo.png', width: 120, height: 120, poster: '#ffffff', file: undefined };
  const src = `${theme.id}-header${extname(image)}`;
  copyFileSync(image, join(dir, src));
  const bytes = readFileSync(image);
  const height = Math.round((600 * bytes.readUInt16LE(8)) / bytes.readUInt16LE(6));
  const poster = existsSync(`${image}.json`) ? JSON.parse(readFileSync(`${image}.json`, 'utf8')).posterColor : theme.palette.band;
  return { src, width: 600, height, poster, file: join(dir, src) };
}

function headerRows(theme: Theme) {
  const { src, width, height, poster } = headerImage(theme);
  return `<tr>
            <td align="center" style="padding: ${width === 600 ? '0' : '32px 0 0 0'}; background-color: ${poster}; border-radius: 8px 8px 0 0;">
              <img src="${src}" alt="${escape(theme.headerArt.alt)}" width="${width}" height="${height}" style="display: block; width: 100%; max-width: ${width}px; height: auto; border-radius: 8px 8px 0 0; background-color: ${poster};">
            </td>
          </tr>
          <tr>
            <td align="center" style="padding: 18px 24px 8px 24px;">
              <p style="margin: 0; font-size: 16px; color: ${theme.palette.accent}; letter-spacing: 4px;">${escape(theme.garland)}</p>
              <p style="margin: 12px 0 0 0; font-size: 16px; color: #6b7280;">Vești bune din România</p>
            </td>
          </tr>`;
}

const HEADER = /<!-- Header -->[\s\S]*?<!-- Intro -->/;
const [plainBody, plainFooter] = plain.split('<!-- Footer -->');

// Each preview is the delivered email itself: the theme as apply-theme.ts stores it,
// rendered by the production builder, with the header pointed at the local copy.
for (const theme of themes) {
  const { src, height, poster, file } = headerImage(theme);
  if (!file) throw new Error(`Theme ${theme.id} needs --art <id>=<header.gif>`);
  const url = `https://goodbrief.ro/email/themes/preview/${theme.id}.gif`;
  const { html } = buildNewsletterEmail({
    ...draft,
    theme: {
      id: theme.id, name: theme.name, garland: theme.garland, closing: theme.closing, palette: theme.palette,
      header: { url, alt: theme.headerArt.alt, width: 600, height, placeholderColor: poster },
    },
  });
  writeFileSync(join(dir, `${theme.id}.html`), html.replace(url, src));
  console.log(`${theme.name}: ${join(dir, `${theme.id}.html`)}`);
}

// Chooser: hidden radio buttons before the email and labels inside it switch the
// theme with CSS alone (Apple Mail on iOS and macOS). Clients that drop the radios or
// :checked, such as Gmail and Outlook, keep the inline styles: all three headers stacked
// with their names, in the first theme's colours.
const n = themes.length;
const on = (i: number) => `#gb-t${i}:checked ~ .gb-mail`;
const css = themes.map((theme, index) => {
  const i = index + 1, { page, accent, band, bandText } = theme.palette;
  const others = themes.map((_, j) => j + 1).filter(j => j !== i);
  return [
    `${on(i)} .gb-tabs{display:block!important;max-height:none!important;overflow:visible!important}`,
    `${others.map(j => `${on(i)} .gb-h${j},${on(i)} .gb-cl${j}`).join(',')}{display:none!important}`,
    `${on(i)} .gb-page{background-color:${page}!important}`,
    `${on(i)} .gb-acc{color:${accent}!important}`,
    `${on(i)} .gb-band{background-color:${band}!important}`,
    `${on(i)} .gb-bt{color:${bandText}!important}`,
    `${on(i)} .gb-pre{display:none!important}`,
    `${on(i)} .gb-tab${i}{background-color:${accent}!important;border-color:${accent}!important;color:#ffffff!important}`,
  ].join('\n    ');
}).join('\n    ');
const [first] = themes;
const radios = themes.map((_, index) =>
  `<input type="radio" name="gb-theme" id="gb-t${index + 1}"${index === 0 ? ' checked' : ''} style="display: none !important; max-height: 0; visibility: hidden; mso-hide: all;">`).join('\n  ');
const tabs = themes.map((theme, index) =>
  `<label for="gb-t${index + 1}" class="gb-tab gb-tab${index + 1}" style="display: inline-block; margin: 4px; padding: 8px 14px; border: 1px solid #d1d5db; border-radius: 999px; font-size: 14px; color: #1f2937; cursor: pointer;">${index + 1} · ${escape(theme.name)}</label>`).join('');
const headers = themes.map((theme, index) => `<div class="gb-h gb-h${index + 1}">
              <p style="margin: 0; padding: 12px 24px; font-size: 13px; line-height: 1.5; color: #6b7280;"><strong style="color: #1f2937;">Tema ${index + 1} din ${n}: ${escape(theme.name)}.</strong> ${escape(theme.hook)}</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${headerRows(theme)}</table>
            </div>`).join('\n            ');
const chooserBody = plainBody
  .replace('<head>', `<head>\n  <style>\n    ${css}\n  </style>`)
  .replace(/(<body[^>]*background-color: )#f5f1eb/, `$1${first.palette.page}`)
  .replace(/(<body[^>]*>)/, `$1\n  ${radios}\n  <div class="gb-mail">`)
  .replace('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f1eb;">',
    `<table class="gb-page" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: ${first.palette.page};">`)
  .replace(HEADER, `<!-- Header -->
          <tr>
            <td style="padding: 0;">
            <div class="gb-tabs" style="display: none; max-height: 0; overflow: hidden; mso-hide: all; padding: 16px 16px 4px; text-align: center;">
              <p style="margin: 0 0 6px; font-size: 13px; color: #6b7280;">Alege tema pentru ${escape(weekId)}:</p>${tabs}
            </div>
            ${headers}
            </td>
          </tr>

          <!-- Intro -->`)
  .replace(/<(h2|a)([^>]*?) style="([^"]*?)color: #3d5f46;/g, `<$1$2 class="gb-acc" style="$3color: ${first.palette.accent};`);
const closings = themes.map((theme, index) =>
  `<p class="gb-cl gb-cl${index + 1} gb-bt" style="margin: 0 0 16px 0; font-size: 16px; color: ${first.palette.bandText}; line-height: 1.5;"><span class="gb-pre">Tema ${index + 1}: </span>${escape(theme.closing)}</p>`).join('\n              ');
const chooserFooter = plainFooter
  .replace('style="padding: 24px; background-color: #f9fafb; border-radius: 0 0 8px 8px;">',
    `class="gb-band" style="padding: 24px; background-color: ${first.palette.band}; border-radius: 0 0 8px 8px;">\n              ${closings}`)
  .replace(/<(p|a)([^>]*?) style="([^"]*?)color: (#6b7280|#3d5f46);/g, `<$1$2 class="gb-bt" style="$3color: ${first.palette.bandText};`)
  .replace('</body>', '  </div>\n</body>');
const chooser = `${chooserBody}<!-- Footer -->${chooserFooter}`;
writeFileSync(join(dir, 'chooser.html'), chooser);
console.log(`Chooser: ${join(dir, 'chooser.html')}`);

if (args.includes('--send')) {
  const files = themes.map(theme => ({ theme, file: headerImage(theme).file }));
  if (files.some(item => !item.file)) throw new Error('Every theme needs --art before sending the chooser');
  const apiKey = process.env.RESEND_API_KEY;
  const recipients = (process.env.TEST_EMAIL || process.env.AMP_USER_EMAIL || '').split(',').map(email => email.trim()).filter(Boolean);
  if (!apiKey || recipients.length !== 1) throw new Error('RESEND_API_KEY and exactly one editor address (TEST_EMAIL or the Amp account email) are required');
  let html = chooser;
  const attachments = files.map(({ theme, file }) => {
    const contentId = `gb-theme-${theme.id}`;
    html = html.split(`src="${basename(file!)}"`).join(`src="cid:${contentId}"`);
    return { filename: basename(file!), content: readFileSync(file!), contentType: 'image/gif', contentId };
  });
  const payload = {
    from: 'Good Brief <buna@goodbrief.ro>', to: recipients, subject: `[TEME] Good Brief ${weekId} – alege tema`, html, attachments,
  };
  const contentHash = createHash('sha256').update(html).update(JSON.stringify(recipients)).digest('hex');
  const receiptPath = join(dir, 'chooser-email.json');
  if (existsSync(receiptPath)) {
    const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
    if (receipt.contentHash === contentHash && receipt.emailId) { console.log(`Chooser already accepted (${receipt.emailId}); not sending again`); process.exit(0); }
    if (receipt.contentHash === contentHash) throw new Error('A previous chooser send has an uncertain outcome; inspect Resend before retrying');
  }
  writeFileSync(receiptPath, JSON.stringify({ contentHash, status: 'sending', attemptedAt: new Date().toISOString() }, null, 2));
  const resend = new Resend(apiKey);
  const result = await sendResendEmailWithRetry(resend.emails.send.bind(resend.emails), payload, {
    idempotencyKey: buildResendEmailIdempotencyKey(`theme-chooser-${weekId}`, payload),
  });
  writeFileSync(receiptPath, JSON.stringify({ contentHash, status: 'accepted', emailId: result.id, acceptedAt: new Date().toISOString() }, null, 2));
  console.log(`Chooser email accepted by Resend (${result.id})`);
}
