// Holiday looks for the newsletter email. Each is a NewsletterTheme with `scene`
// set, stored on a draft like any theme (npm run apply-theme -- --holiday <id>),
// so draft.theme alone decides how an edition looks.
//
// Everything animated is CSS guarded by @supports, so it runs where CSS animation
// does (iOS Mail, Apple Mail, Samsung Email): the header scene from
// holiday-scenes.ts and the snow drifting over the whole email. Gmail and Outlook
// drop that CSS; the scene and the particles stay hidden by their inline
// display:none, and those clients show the header GIF rendered from the same
// scene (Outlook desktop shows its first frame). All animation uses transform and
// opacity only, which the compositor handles without re-laying out the email on
// every frame.

import { readFileSync } from 'node:fs';
import type { NewsletterTheme } from '../types.js';
import { HOLIDAY_SCENES, type HolidayScene } from './holiday-scenes.js';

export const HOLIDAY_SCENE_IDS = ['first-snow', 'mos-craciun', 'new-year'] as const;

export type HolidaySceneId = (typeof HOLIDAY_SCENE_IDS)[number];

const IMAGE_BASE_URL = 'https://goodbrief.ro/email/themes/holiday';

export function isHolidayScene(id: string): id is HolidaySceneId {
  return (HOLIDAY_SCENE_IDS as readonly string[]).includes(id);
}

export function holidayImageUrl(scene: HolidaySceneId, file: string): string {
  return `${IMAGE_BASE_URL}/${scene}/${file}`;
}

function holidayTheme(scene: HolidaySceneId, name: string, alt: string, palette: NewsletterTheme['palette']): NewsletterTheme {
  return {
    id: scene,
    name,
    scene,
    header: { url: holidayImageUrl(scene, 'header.gif'), alt, width: 600, height: 300, placeholderColor: palette.band },
    palette,
  };
}

const HOLIDAY_THEMES: Record<HolidaySceneId, NewsletterTheme> = {
  'first-snow': holidayTheme('first-snow', 'Prima ninsoare', 'Good Brief: un sat de munte sub prima ninsoare',
    { page: '#dfe9f3', accent: '#2f5f8f', band: '#dfe9f3', bandText: '#26405a' }),
  'mos-craciun': holidayTheme('mos-craciun', 'Moș Crăciun', 'Good Brief: Moș Crăciun iese pe hornul lui GB, într-un sat din Maramureș',
    { page: '#22306e', accent: '#a8231b', band: '#22306e', bandText: '#eef1fb' }),
  'new-year': holidayTheme('new-year', 'Revelion', 'Good Brief: deasupra Bucureștiului înzăpezit, artificiile desenează steaua cu opt colțuri de pe ie',
    { page: '#120f45', accent: '#4a3aa8', band: '#120f45', bandText: '#f4ecd8' }),
};

export function getHolidayTheme(id: string): NewsletterTheme {
  if (!isHolidayScene(id)) {
    throw new Error(`Unknown holiday look ${id}; use one of ${HOLIDAY_SCENE_IDS.join(', ')}`);
  }
  return HOLIDAY_THEMES[id];
}

interface Drift {
  glyphs: string[];
  colors: string[];
  count: number;
  minSize: number;
  maxSize: number;
  spin: number;
}

// U+FE0E asks for the monochrome text glyph, so CSS colour applies on iOS.
const FLAKE = '❄\uFE0E';
const FLAKE_ALT = '❅\uFE0E';

const DRIFT: Record<HolidaySceneId, Drift> = {
  'first-snow': { glyphs: [FLAKE, FLAKE_ALT, '•'], colors: ['#a9c3de', '#bcd1e7', '#94b3d4'], count: 18, minSize: 9, maxSize: 20, spin: 180 },
  'mos-craciun': { glyphs: [FLAKE, FLAKE_ALT, '•'], colors: ['#c9d4f2', '#b3c2ea', '#dde4f7'], count: 18, minSize: 9, maxSize: 20, spin: 180 },
  'new-year': { glyphs: ['▬', '●', '✦'], colors: ['#e2b54a', '#e86a92', '#4cc3d9', '#9b7bea'], count: 18, minSize: 7, maxSize: 13, spin: 720 },
};

// Sprites a scene embeds as data URIs arrive with the email itself, so the scene never
// starts with pieces missing while images download. Only clients that run the scene's
// CSS show them, and those (Apple Mail, iOS Mail, Samsung Email) display data URIs.
const IMAGE_DIR = new URL('../../public/email/themes/holiday/', import.meta.url);
const DATA_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg' };

function getHolidayScene(scene: HolidaySceneId): HolidayScene {
  const inline = (file: string) =>
    `data:${DATA_TYPES[file.split('.').pop()!]};base64,${readFileSync(new URL(`${scene}/${file}`, IMAGE_DIR)).toString('base64')}`;
  return HOLIDAY_SCENES[scene](`${IMAGE_BASE_URL}/${scene}/`, inline);
}

/** Every image a holiday look's email loads, as public URLs and paths under public/. */
export function getHolidayAssets(scene: string): { url: string; path: string }[] {
  if (!isHolidayScene(scene)) throw new Error(`Unknown holiday look ${scene}`);
  return getHolidayScene(scene).assets.map(file => ({
    url: holidayImageUrl(scene, file),
    path: `email/themes/holiday/${scene}/${file}`,
  }));
}

// Seeded so the same theme always renders the same HTML (delivery hashes stay stable).
function seededRandom(seed: string): () => number {
  let state = [...seed].reduce((acc, char) => Math.imul(acc ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DriftParticle {
  glyph: string;
  css: string;
}

// Each particle starts somewhere down the email and falls this far before fading out,
// so the snow covers a long email without animating layout properties.
const FALL_PX = 820;

function driftParticles(scene: HolidaySceneId): DriftParticle[] {
  const random = seededRandom(scene);
  const { glyphs, colors, count, minSize, maxSize } = DRIFT[scene];
  return Array.from({ length: count }, (_, index) => {
    const size = Math.round(minSize + random() * (maxSize - minSize));
    const duration = Math.round(14 + random() * 12);
    const delay = Math.round(random() * duration);
    const css = [
      `left:${(2 + (96 * (index + random())) / count).toFixed(1)}%`,
      `top:${(((index * 37) % count) / count * 92).toFixed(1)}%`,
      `font-size:${size}px`,
      `color:${colors[Math.floor(random() * colors.length)]}`,
      `animation-name:gb-fall-${index % 3}`,
      `animation-duration:${duration}s`,
      `animation-delay:-${delay}s`,
    ].join(';');
    return { glyph: glyphs[Math.floor(random() * glyphs.length)], css };
  });
}

export function renderHolidayStyle(scene: HolidaySceneId): string {
  const particles = driftParticles(scene)
    .map((particle, index) => `.gb-f${index}{${particle.css}}`)
    .join('');
  const sways = [18, -14, 10];
  const keyframes = sways
    .map((sway, index) =>
      `@keyframes gb-fall-${index}{0%{transform:translate3d(0,-40px,0) rotate(0deg);opacity:0}` +
      `12%{opacity:.85}50%{transform:translate3d(${sway}px,${FALL_PX / 2}px,0) rotate(${DRIFT[scene].spin / 2}deg)}` +
      `88%{opacity:.85}100%{transform:translate3d(0,${FALL_PX}px,0) rotate(${DRIFT[scene].spin}deg);opacity:0}}`
    )
    .join('');
  const { css, driftStart } = getHolidayScene(scene);
  const snowStart = driftStart
    ? `.gb-flakes{animation:gb-amb-snow 1.2s ${driftStart}s both}@keyframes gb-amb-snow{from{opacity:0}to{opacity:1}}`
    : '';
  return `
  <style>
    @supports (animation-name: gb-fall-0) {
      .gb-stage{position:relative;overflow:hidden}
      .gb-f{display:block!important;position:absolute;z-index:3;pointer-events:none;font-style:normal;line-height:1;opacity:0;animation-timing-function:linear;animation-iteration-count:infinite}
      ${particles}
      ${keyframes}
      ${snowStart}
      .gb-gif{display:none!important}
      .gb-hero{display:block!important}
      .gb-scene{display:block;position:relative;overflow:hidden;border-radius:8px 8px 0 0;line-height:0;cursor:pointer;-webkit-tap-highlight-color:rgba(0,0,0,0);-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
      .gb-scene img,.gb-scene svg,.gb-scene i{pointer-events:none}
      .gb-l{position:absolute;display:block;max-width:none}
      .gb-w{position:absolute;left:0;top:0;width:100%;height:100%}
      .gb-pill{right:2.5%;bottom:6%;padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.88);color:#1f2937;font:600 12px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.2)}
      ${css}
      @media (prefers-reduced-motion: reduce){.gb-f{display:none!important}.gb-scene *,.gb-flakes{animation:none!important}.gb-pill{display:none}}
    }
  </style>`;
}

/** Opens the stage that holds the CSS drift layer; Outlook skips the particles entirely. */
export function renderHolidayStageOpen(scene: HolidaySceneId): string {
  const particles = driftParticles(scene)
    .map((particle, index) => `<i class="gb-f gb-f${index}" style="display: none;" aria-hidden="true">${particle.glyph}</i>`)
    .join('');
  return `
  <div class="gb-stage">
  <!--[if !mso]><!--><div class="gb-flakes">${particles}</div><!--<![endif]-->`;
}

/** The CSS scene that replaces the header GIF where CSS animation runs; tapping it replays the scene. */
export function renderHolidayHero(scene: HolidaySceneId, escapedAlt: string): string {
  return `<!--[if !mso]><!--><div class="gb-hero" style="display: none;"><input type="checkbox" id="gb-r" class="gb-r" style="display: none;"><label for="gb-r" class="gb-scene"><img src="${holidayImageUrl(scene, 'backdrop.jpg')}" alt="${escapedAlt}" width="600" height="300" style="display: block; width: 100%; height: auto; border: 0;">${getHolidayScene(scene).markup}
<span class="gb-l gb-pill">↻ Încă o dată</span></label></div><!--<![endif]-->`;
}
