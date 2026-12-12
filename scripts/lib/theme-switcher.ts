// Proposed weekly themes for the Saturday editor proof. The designing-weekly-themes
// skill writes <run>/themes/themes.json and one budgeted header GIF per theme; the
// proof then carries buttons that switch between the themes with CSS alone.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ProposedTheme {
  id: string;
  name: string;
  hook: string;
  garland: string;
  closing: string;
  palette: { page: string; accent: string; band: string; bandText: string };
  headerArt: { alt: string };
}

export interface ThemeOption {
  theme: ProposedTheme;
  file: string;
  height: number;
  placeholderColor: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const MAX_HEADER_BYTES = 300_000;
const MAX_FIRST_FRAME_BYTES = 100_000;

/** Reads <run>/themes/; undefined when the run proposed no themes. */
export function loadThemeOptions(directory: string): ThemeOption[] | undefined {
  const path = join(directory, 'themes', 'themes.json');
  if (!existsSync(path)) return undefined;
  const { themes } = JSON.parse(readFileSync(path, 'utf8')) as { themes: ProposedTheme[] };
  if (!Array.isArray(themes) || themes.length < 2 || themes.length > 4) throw new Error('themes.json needs 2–4 themes');
  return themes.map(theme => {
    const { palette } = theme;
    if (!/^[a-z0-9-]+$/.test(theme.id ?? '') || !theme.name || !theme.garland || !theme.closing || !theme.headerArt?.alt) {
      throw new Error(`Theme ${theme.id} is missing its id, name, garland, closing or alt text`);
    }
    for (const color of [palette?.page, palette?.accent, palette?.band, palette?.bandText]) {
      if (!HEX.test(color ?? '')) throw new Error(`Theme ${theme.id} has an invalid colour: ${color}`);
    }
    const file = join(directory, 'themes', `${theme.id}.gif`);
    const bytes = readFileSync(file);
    const report = JSON.parse(readFileSync(`${file}.json`, 'utf8'));
    if (bytes.subarray(0, 3).toString('ascii') !== 'GIF' || bytes.length > MAX_HEADER_BYTES || report.firstFrameBytes > MAX_FIRST_FRAME_BYTES) {
      throw new Error(`Header ${file} is not a GIF within the 300 KB / 100 KB first-frame budget; rebuild it with build-header.mjs`);
    }
    if (!HEX.test(report.posterColor ?? '')) throw new Error(`Header report for ${theme.id} has no placeholder colour`);
    return { theme, file, height: Math.round((600 * bytes.readUInt16LE(8)) / bytes.readUInt16LE(6)), placeholderColor: report.posterColor };
  });
}

export function hashThemeOptions(options: ThemeOption[]): string {
  const hasher = createHash('sha256');
  for (const option of options) hasher.update(JSON.stringify(option.theme)).update(readFileSync(option.file));
  return hasher.digest('hex');
}

const escape = (value: string) => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);

/**
 * Adds theme buttons to the editor proof. Hidden radio buttons before the content and
 * labels inside it switch the header, colours and closing line in Apple Mail (iOS and
 * macOS). Clients that drop the radios or :checked, such as Gmail and Outlook, keep the
 * inline styles: every header stacked with its name, in the first theme's colours.
 * Tapping a button only changes what the reader sees; nothing is sent.
 */
export function addThemeSwitcher(html: string, options: ThemeOption[], weekId: string, src: (option: ThemeOption) => string): string {
  const [first] = options.map(option => option.theme);
  const on = (i: number) => `#gb-t${i}:checked ~ .gb-mail`;
  const css = options.map(({ theme }, index) => {
    const i = index + 1, { page, accent, band, bandText } = theme.palette;
    const others = options.map((_, j) => j + 1).filter(j => j !== i);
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
  const radios = options.map((_, index) =>
    `<input type="radio" name="gb-theme" id="gb-t${index + 1}"${index === 0 ? ' checked' : ''} style="display: none !important; max-height: 0; visibility: hidden; mso-hide: all;">`).join('\n  ');
  const tabs = options.map(({ theme }, index) =>
    `<label for="gb-t${index + 1}" class="gb-tab gb-tab${index + 1}" style="display: inline-block; margin: 4px; padding: 8px 14px; border: 1px solid #d1d5db; border-radius: 999px; font-size: 14px; color: #1f2937; cursor: pointer;">${index + 1} · ${escape(theme.name)}</label>`).join('');
  const headers = options.map((option, index) => {
    const { theme } = option;
    return `<div class="gb-h gb-h${index + 1}">
        <p style="margin: 0; padding: 12px 0; font-size: 13px; line-height: 1.5; color: #6b7280;"><strong style="color: #1f2937;">Tema ${index + 1} din ${options.length}: ${escape(theme.name)}.</strong> ${escape(theme.hook)}</p>
        <img src="${src(option)}" alt="${escape(theme.headerArt.alt)}" width="600" height="${option.height}" style="display: block; width: 100%; max-width: 600px; height: auto; border: 0; border-radius: 8px; background-color: ${option.placeholderColor};">
        <p style="margin: 14px 0 0; text-align: center; font-size: 16px; color: ${theme.palette.accent}; letter-spacing: 4px;">${escape(theme.garland)}</p>
      </div>`;
  }).join('\n      ');
  const closings = options.map(({ theme }, index) =>
    `<p class="gb-cl gb-cl${index + 1} gb-bt" style="margin: 0 0 8px; font-size: 16px; line-height: 1.5; color: ${first.palette.bandText};"><span class="gb-pre">Tema ${index + 1}: </span>${escape(theme.closing)}</p>`).join('\n      ');

  const parts = [
    [/<\/head>/, `<style>\n    ${css}\n  </style></head>`],
    [/(<body[^>]*?)background:#f5f1eb/, `$1background:${first.palette.page}`],
    [/(<body[^>]*>)/, `$1\n  ${radios}\n  <div class="gb-mail"><div class="gb-page" style="background-color: ${first.palette.page}; padding: 1px 0;">`],
    [/<header [^>]*>[\s\S]*?<\/header>/, `<div class="gb-tabs" style="display: none; max-height: 0; overflow: hidden; mso-hide: all; text-align: center;">
        <p style="margin: 0 0 6px; font-size: 13px; color: #6b7280;">Teme propuse pentru ${escape(weekId)}. Apasă ca să le compari:</p>${tabs}
      </div>
      ${headers}`],
    [/<\/main>/, `<div class="gb-band" style="margin: 24px -24px -32px; padding: 24px; text-align: center; border-radius: 0 0 8px 8px; background-color: ${first.palette.band};">
      ${closings}
      </div>
    </main>`],
    [/<\/body>/, '</div></div>\n  </body>'],
  ] as const;
  let out = html;
  for (const [pattern, replacement] of parts) {
    if (!pattern.test(out)) throw new Error(`Cannot add theme buttons: proof layout changed near ${pattern}`);
    out = out.replace(pattern, replacement);
  }
  return out.replace(/<(h2|a) style="([^"]*?)color:#3d5f46/g, `<$1 class="gb-acc" style="$2color:${first.palette.accent}`);
}
