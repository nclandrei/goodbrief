#!/usr/bin/env npx tsx
// Renders the staged edition in each proposed theme, exactly as the delivered email
// would look: the theme as apply-theme.ts stores it, rendered by the production builder.
// Usage: npx tsx preview-themes.ts <run-directory>
// Reads <run>/draft.json and <run>/themes/ (themes.json plus one header GIF per theme);
// writes <run>/themes/preview/<id>.html. The editor proof itself carries the theme
// buttons; see scripts/lib/theme-switcher.ts.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildNewsletterEmail } from '../../../../scripts/lib/newsletter-email.js';
import { loadThemeOptions } from '../../../../scripts/lib/theme-switcher.js';
import type { NewsletterDraft } from '../../../../scripts/types.js';

const [runArgument] = process.argv.slice(2);
if (!runArgument || runArgument === '--help') {
  console.error('Usage: npx tsx preview-themes.ts <run-directory>');
  process.exit(runArgument ? 0 : 1);
}
const run = resolve(runArgument);
const options = loadThemeOptions(run);
if (!options) throw new Error(`No ${join(run, 'themes', 'themes.json')}`);
const draft = JSON.parse(readFileSync(join(run, 'draft.json'), 'utf8')) as NewsletterDraft;
const dir = join(run, 'themes', 'preview');
mkdirSync(dir, { recursive: true });

for (const { theme, file, height, placeholderColor } of options) {
  const url = `https://goodbrief.ro/email/themes/preview/${theme.id}.gif`;
  const { html } = buildNewsletterEmail({
    ...draft,
    theme: {
      id: theme.id, name: theme.name, garland: theme.garland, closing: theme.closing, palette: theme.palette,
      header: { url, alt: theme.headerArt.alt, width: 600, height, placeholderColor },
    },
  });
  copyFileSync(file, join(dir, `${theme.id}.gif`));
  writeFileSync(join(dir, `${theme.id}.html`), html.replace(url, `${theme.id}.gif`));
  console.log(`${theme.name}: ${join(dir, `${theme.id}.html`)}`);
}
