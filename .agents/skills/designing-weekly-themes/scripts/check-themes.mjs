#!/usr/bin/env node
// Checks a weekly themes.json against the designing-weekly-themes contract.
// Usage: node check-themes.mjs <themes.json>
// Prints every problem and exits 1, or prints a one-line summary and exits 0.
import { readFileSync } from 'node:fs';

const HOOK_TYPES = ['person', 'date', 'tradition', 'news', 'season'];
const NEEDS_EVIDENCE = ['person', 'date', 'tradition'];
const path = process.argv[2];
if (!path || path === '--help') {
  console.log('Usage: node check-themes.mjs <themes.json>');
  process.exit(path ? 0 : 1);
}

const errors = [];
const text = (value, min, label) => {
  if (typeof value !== 'string' || value.trim().length < min) errors.push(`${label} needs at least ${min} characters`);
};

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

let data;
try {
  data = JSON.parse(readFileSync(path, 'utf8'));
} catch (error) {
  console.error(`Cannot read ${path} as JSON: ${error.message}`);
  process.exit(1);
}

if (!/^\d{4}-W\d{2}$/.test(data.weekId ?? '')) errors.push('weekId must look like 2026-W51');
if (!/^\d{4}-\d{2}-\d{2}$/.test(data.sendDate ?? '') || new Date(`${data.sendDate}T12:00:00Z`).getUTCDay() !== 1) {
  errors.push('sendDate must be a Monday in YYYY-MM-DD form');
}
if (!Array.isArray(data.candidatesConsidered) || data.candidatesConsidered.length < 8) {
  errors.push('candidatesConsidered must list at least 8 hooks you searched for');
}
const themes = Array.isArray(data.themes) ? data.themes : [];
if (themes.length !== 3) errors.push(`themes must hold exactly 3 options, found ${themes.length}`);

for (const [i, theme] of themes.entries()) {
  const at = `themes[${i}]${theme?.id ? ` (${theme.id})` : ''}`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(theme.id ?? '')) errors.push(`${at}.id must be a lowercase-hyphen slug`);
  text(theme.name, 3, `${at}.name`);
  if (!HOOK_TYPES.includes(theme.hookType)) errors.push(`${at}.hookType must be one of ${HOOK_TYPES.join(', ')}`);
  text(theme.hook, 30, `${at}.hook`);
  text(theme.concept, 60, `${at}.concept`);
  const evidence = Array.isArray(theme.evidence) ? theme.evidence : [];
  if (evidence.some(item => typeof item?.claim !== 'string' || !/^https?:\/\//.test(item?.url ?? ''))) {
    errors.push(`${at}.evidence items need a claim and an http(s) url`);
  }
  if (NEEDS_EVIDENCE.includes(theme.hookType) && evidence.length === 0) {
    errors.push(`${at} is a ${theme.hookType} hook and needs evidence you opened`);
  }
  const art = theme.headerArt ?? {};
  text(art.style, 4, `${at}.headerArt.style`);
  text(art.scene, 80, `${at}.headerArt.scene`);
  text(art.motion, 40, `${at}.headerArt.motion`);
  text(art.logoRole, 20, `${at}.headerArt.logoRole`);
  text(art.alt, 15, `${at}.headerArt.alt`);
  const palette = theme.palette ?? {};
  for (const key of ['page', 'accent', 'band', 'bandText']) {
    if (!/^#[0-9a-fA-F]{6}$/.test(palette[key] ?? '')) errors.push(`${at}.palette.${key} must be a #rrggbb colour`);
  }
  if (/^#[0-9a-fA-F]{6}$/.test(palette.accent ?? '') && contrast(palette.accent, '#ffffff') < 4.5) {
    errors.push(`${at}.palette.accent has ${contrast(palette.accent, '#ffffff').toFixed(2)}:1 on white; needs 4.5:1`);
  }
  if (/^#[0-9a-fA-F]{6}$/.test(palette.band ?? '') && /^#[0-9a-fA-F]{6}$/.test(palette.bandText ?? '') &&
      contrast(palette.band, palette.bandText) < 4.5) {
    errors.push(`${at}.palette.bandText has ${contrast(palette.band, palette.bandText).toFixed(2)}:1 on band; needs 4.5:1`);
  }
  text(theme.garland, 3, `${at}.garland`);
  text(theme.closing, 15, `${at}.closing`);
  if ((theme.closing ?? '').length > 120) errors.push(`${at}.closing is over 120 characters`);
}

const types = new Set(themes.map(theme => theme.hookType));
if (themes.length === 3 && types.size !== 3) errors.push('the three themes need three different hookType values');
if (themes.length && !types.has('news')) errors.push('at least one theme needs hookType "news", drawn from this edition');
if (new Set(themes.map(theme => theme.id)).size !== themes.length) errors.push('theme ids must be distinct');
const styles = themes.map(theme => (theme.headerArt?.style ?? '').trim().toLowerCase());
if (new Set(styles).size !== styles.length) errors.push('each theme needs its own headerArt.style');

if (errors.length) {
  console.error(errors.map(error => `- ${error}`).join('\n'));
  process.exit(1);
}
console.log(`OK ${data.weekId}: ${themes.map(theme => `${theme.id} (${theme.hookType})`).join(', ')}`);
