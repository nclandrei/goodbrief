// Animated headers for mail apps that run CSS animation (iOS Mail, Apple Mail,
// Samsung Email). Each scene is a small still painting plus sprites moved with
// transform and opacity only, so it starts the moment the email opens, runs on
// the compositor, and downloads ~70-100 KB instead of a large GIF. Gmail and
// Outlook drop this CSS and show the header GIF rendered from the same scene.
//
// Every sequence animation has an "-a" and a "-b" copy. Tapping the header
// toggles a hidden checkbox that swaps the names, which replays the scene.
// Scene units are 1000 x 500: x% = x / 10 and y% = y / 5.

export interface HolidayScene {
  /** Files the email loads from the theme's image folder: the backdrop first, the Gmail GIF last. */
  assets: string[];
  markup: string;
  css: string;
  /** Seconds until the scene settles; the Gmail GIF is captured over this span. */
  seconds: number;
  /** When the email-wide snow or confetti starts, in seconds. */
  driftStart: number;
}

const pct = (value: number) => `${+value.toFixed(2)}%`;
const at = (x: number, y: number, w: number, h?: number) =>
  `left:${pct(x / 10)};top:${pct(y / 5)};width:${pct(w / 10)}${h === undefined ? '' : `;height:${pct(h / 5)}`}`;
const around = (cx: number, cy: number, w: number, h = w) => at(cx - w / 2, cy - h / 2, w, h);
const glow = (rgb: string, strength = 0.85) =>
  `background:radial-gradient(closest-side,rgba(${rgb},${strength}),rgba(${rgb},${+(strength * 0.35).toFixed(2)}) 50%,rgba(${rgb},0))`;

const STAR = 'M0 -8L2 -2L8 0L2 2L0 8L-2 2L-8 0L-2 -2Z';
const star = (cls: string, fill: string) =>
  `<svg class="gb-l ${cls}" viewBox="-8 -8 16 16" aria-hidden="true"><path d="${STAR}" fill="${fill}"/></svg>`;
// A wide faint stroke under the dots stands in for a glow: CSS filters on animated layers drop frames in WebKit.
const sparks = (cls: string, viewBox: string, d: string, width: number, extra = '') =>
  `<svg class="gb-l ${cls}" viewBox="${viewBox}" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round"><path d="${d}" stroke-width="${+(width * 2.6).toFixed(1)}" stroke-opacity=".22"/><path d="${d}" stroke-width="${width}"/></g>${extra}</svg>`;

type Step = [selector: string, ...animations: string[]];

/** Keyframes and their replay twins, plus one animation rule per step ("name duration delay easing"). */
function sequence(keyframes: Record<string, string>, steps: Step[]): string {
  const frames = Object.entries(keyframes)
    .map(([name, body]) => `@keyframes ${name}-a{${body}}@keyframes ${name}-b{${body}}`)
    .join('');
  const rules = steps
    .map(([selector, ...specs]) => {
      const names = specs.map(spec => spec.split(' ')[0]);
      const a = specs.map((spec, i) => `${names[i]}-a${spec.slice(names[i].length)} both`).join(',');
      const b = names.map(name => `${name}-b`).join(',');
      return `.gb-scene ${selector}{animation:${a}}.gb-r:checked+.gb-scene ${selector}{animation-name:${b}}`;
    })
    .join('');
  return frames + rules;
}

const SHARED_FRAMES = {
  on: 'from{opacity:0}to{opacity:1}',
  squash: '0%{transform:scale(1,1)}25%{transform:scale(1.07,.9)}55%{transform:scale(.97,1.05)}80%{transform:scale(1.01,.99)}100%{transform:scale(1,1)}',
  pill: '0%,92%{opacity:0;transform:translateY(30%)}100%{opacity:1;transform:translateY(0)}',
  trail: '0%{opacity:0;transform:scale(1)}6%{opacity:1}80%{opacity:.8;transform:scale(.7)}100%{opacity:0;transform:scale(.4)}',
};

// Prima ninsoare: the season's first flake drifts down onto GB, its snow cap
// blooms, the windows warm up, the snow starts over the whole email and a child
// on a wooden sled whizzes past.
function firstSnow(dir: string): HolidayScene {
  const lights = [[126, 407], [157, 415], [329, 404], [349, 408], [570, 445], [595, 446], [844, 445], [909, 445], [935, 448]];
  const arms = [0, 60, 120, 180, 240, 300]
    .map(angle => `<path transform="rotate(${angle})" d="M0 0V-11M0 -7L-3 -10M0 -7L3 -10M0 -3.5L-2 -5.5M0 -3.5L2 -5.5"/>`)
    .join('');
  const ring = [0, 45, 90, 135, 180, 225, 270, 315]
    .map(angle => `<path transform="rotate(${angle}) translate(0 -34) scale(${angle % 90 ? 0.7 : 1.1})" d="${STAR}" fill="#fff" stroke="#9fbbdc" stroke-width="1"/>`)
    .join('');
  const trail = [0, 1, 2, 3];
  const markup = `
<div class="gb-w fs-lights">${lights.map((_, i) => `<i class="gb-l fs-l fs-l${i}"></i>`).join('')}</div>
<div class="gb-l fs-g"><img class="fs-img" src="${dir}badge.png" alt=""><img class="gb-l fs-img fs-cap" src="${dir}cap.png" alt=""></div>
<i class="gb-l fs-flash"></i><svg class="gb-l fs-spark" viewBox="-50 -50 100 100" aria-hidden="true">${ring}</svg>
${trail.map(k => `<div class="gb-w fs-tx${k}"><div class="gb-w fs-ty${k}">${star(`fs-tw fs-tw${k}`, '#fff')}</div></div>`).join('')}
<div class="gb-w fs-fx"><div class="gb-w fs-fy"><svg class="gb-l fs-flake" viewBox="-13 -13 26 26" aria-hidden="true"><g fill="none" stroke-linecap="round"><g stroke="#8fb0d6" stroke-width="3.4" stroke-opacity=".55">${arms}</g><g stroke="#fff" stroke-width="1.5">${arms}</g></g></svg></div></div>
<div class="gb-w fs-kx"><div class="gb-w fs-ky"><div class="gb-l fs-kid"><i class="gb-l fs-spray"></i><img class="fs-img" src="${dir}sled.png" alt=""></div></div></div>`;
  const css = `
.fs-l{${glow('255,196,112')}}${lights.map(([x, y], i) => `.fs-l${i}{${around(x, y, 64)}}`).join('')}
.fs-g{left:41.43%;top:13.84%;width:17.14%;transform-origin:50% 91.3%}
.fs-img{display:block;width:100%;height:auto}
.fs-cap{left:0;top:0;transform-origin:50% 33%}
.fs-flash{${around(500, 77, 130)};${glow('255,255,255', 0.9)};opacity:0}
.fs-spark{${around(500, 77, 110)};opacity:0}
.fs-tw{${around(120, -24, 12)};opacity:0}
.fs-flake{${around(120, -24, 48)};opacity:0}
.fs-kid{${at(-170, 386, 150)};transform-origin:50% 100%}
.fs-spray{left:-10%;top:56%;width:36%;height:46%;${glow('255,255,255', 0.95)};animation:gb-amb-spray .3s linear infinite}
@keyframes gb-amb-spray{0%{transform:scale(.55);opacity:.95}100%{transform:translateX(-30%) scale(1.25);opacity:0}}
${sequence(
  {
    ...SHARED_FRAMES,
    'fs-fx': '0%{transform:translateX(0)}25%{transform:translateX(13%)}45%{transform:translateX(10%)}72%{transform:translateX(27%)}100%{transform:translateX(38%)}',
    'fs-fy': 'from{transform:translateY(0)}to{transform:translateY(20.24%)}',
    'fs-flash': '0%{opacity:0;transform:scale(.3)}20%{opacity:.9}100%{opacity:0;transform:scale(1.2)}',
    'fs-flake': '0%{opacity:0;transform:rotate(0)}10%{opacity:1}96%{opacity:1}100%{opacity:0;transform:rotate(320deg)}',
    'fs-spark': '0%{opacity:0;transform:scale(.3) rotate(0)}25%{opacity:1}100%{opacity:0;transform:scale(1.3) rotate(25deg)}',
    'fs-cap': '0%{transform:scale(.5,0)}45%{transform:scale(1.06,1.22)}70%{transform:scale(.98,.9)}85%{transform:scale(1.01,1.03)}100%{transform:scale(1,1)}',
    'fs-kx': 'from{transform:translateX(0)}to{transform:translateX(135%)}',
    'fs-ky': '0%,42%{transform:translateY(0)}50%{transform:translateY(-7%)}58%{transform:translateY(0)}62%{transform:translateY(-1.2%)}66%,100%{transform:translateY(0)}',
    'fs-kr': '0%,40%{transform:rotate(0)}47%{transform:rotate(-10deg)}56%{transform:rotate(7deg)}63%{transform:rotate(-2deg)}68%,100%{transform:rotate(0)}',
  },
  [
    ['.fs-fx', 'fs-fx 1.9s .35s ease-in-out'],
    ['.fs-fy', 'fs-fy 1.9s .35s cubic-bezier(.3,.1,.55,1)'],
    ['.fs-flake', 'fs-flake 1.9s .35s linear'],
    ...trail.flatMap((k): Step[] => {
      const delay = +(0.35 + 0.07 * (k + 1)).toFixed(2);
      return [
        [`.fs-tx${k}`, `fs-fx 1.9s ${delay}s ease-in-out`],
        [`.fs-ty${k}`, `fs-fy 1.9s ${delay}s cubic-bezier(.3,.1,.55,1)`],
        [`.fs-tw${k}`, `trail 1.9s ${delay}s linear`],
      ];
    }),
    ['.fs-flash', 'fs-flash .6s 2.22s ease-out'],
    ['.fs-spark', 'fs-spark .8s 2.2s ease-out'],
    ['.fs-cap', 'fs-cap .75s 2.25s ease-out'],
    ['.fs-g', 'squash .65s 2.3s ease-out'],
    ...lights.map((_, i): Step => [`.fs-l${i}`, `on .6s ${+(2.5 + i * 0.1).toFixed(2)}s ease-out`]),
    ['.fs-kx', 'fs-kx 2.3s 2.9s linear'],
    ['.fs-ky', 'fs-ky 2.3s 2.9s ease-in-out'],
    ['.fs-kid', 'fs-kr 2.3s 2.9s ease-in-out'],
    ['.gb-pill', 'pill 5.6s 0s ease-out'],
  ]
)}`;
  return { assets: ['backdrop.jpg', 'badge.png', 'cap.png', 'sled.png', 'header.gif'], markup, css, seconds: 5.6, driftStart: 2.35 };
}

// Moș Crăciun: the sleigh sweeps over the Maramureș village; Santa crouches, springs
// out of his seat, somersaults over to GB's snowy chimney, lands and drops in behind
// it, and the village lights up from GB outwards.
//
// Santa is one element from start to finish, inside the sleigh's moving layers, so he
// rides with it exactly. Once he leaps, his own keyframes subtract the sleigh's further
// motion, sampled from the same curves the sleigh uses. Nothing swaps one copy of him
// for another, and the chimney hides him as he drops, so no clipping box is needed.
const SLEIGH = { x: 1030, y: 30, w: 230, h: (230 * 116) / 345 };
const SANTA = { w: 38, h: 38 * 1.2391 };
// Santa's box inside the sleigh box: his boots stay above the bottom of the side panel.
const SEAT = { x: 139, y: 17 };
// His box when his boots touch the snow on top of GB's chimney.
const LAND = { x: 217, y: 198.5 };
const SLEIGH_START = 0.3;
const SLEIGH_SECONDS = 2.35;
// The sleigh bottoms out at this point of its path, level and between bobs; Santa leaps then.
const TURN = 0.53;
const LEAP = SLEIGH_START + TURN * SLEIGH_SECONDS;
const LEAP_SECONDS = 0.85;
const APEX = 40;
const RISE = 20;
const DIP = { depth: 4, seconds: 0.2 };
const SETTLE_SECONDS = 0.16;
const DROP = { distance: 70, seconds: 0.3 };
const FRAME = 1 / 30;

const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** CSS ease-in-out, cubic-bezier(.42, 0, .58, 1): the eased progress at time progress x. */
function easeInOut(x: number): number {
  let t = x;
  for (let i = 0; i < 8; i++) {
    const at = 1.26 * t * (1 - t) ** 2 + 1.74 * t * t * (1 - t) + t ** 3;
    const slope = 1.26 * (1 - t) ** 2 + 0.96 * t * (1 - t) + 1.26 * t * t;
    t -= (at - x) / slope;
  }
  return t * t * (3 - 2 * t);
}

/** How far the sleigh has moved from its start at time t (scene units), as mc-px and mc-py move it. */
function sleighOffset(t: number): { x: number; y: number } {
  const u = Math.min(Math.max((t - SLEIGH_START) / SLEIGH_SECONDS, 0), 1);
  if (u <= TURN) return { x: (-740 * u) / TURN, y: 65 * easeInOut(u / TURN) };
  const v = (u - TURN) / (1 - TURN);
  return { x: -740 - 620 * v, y: 65 - 105 * easeInOut(v) };
}

/** The sleigh's tilt: nose down as it dives in, level at the turn, nose up as it climbs away. */
const tiltAt = (u: number) => 16 * (smoothstep((u - 0.28) / 0.6) - smoothstep((TURN - 0.28) / 0.6));

/** Times from each bound to the next in steps of about one 30 fps frame, including every bound. */
function frames(...bounds: number[]): number[] {
  const times = [bounds[0]];
  for (let i = 1; i < bounds.length; i++) {
    const steps = Math.max(1, Math.round((bounds[i] - bounds[i - 1]) / FRAME));
    for (let k = 1; k <= steps; k++) times.push(bounds[i - 1] + ((bounds[i] - bounds[i - 1]) * k) / steps);
  }
  return times;
}

/** Keyframes that sample a transform at the given times, as percentages of their span. */
function sampled(times: number[], transform: (t: number) => string): string {
  const [first, last] = [times[0], times[times.length - 1]];
  const values = times.map(transform);
  return times
    // A sample equal to both neighbours adds nothing to linear interpolation.
    .filter((_, i) => values[i] !== values[i - 1] || values[i] !== values[i + 1])
    .map(t => `${pct(((t - first) / (last - first)) * 100)}{transform:${transform(t)}}`)
    .join('');
}

const fixed = (value: number) => `${+value.toFixed(1)}`;

function mosCraciun(_dir: string, inline: (file: string) => string): HolidayScene {
  const lights = [[404, 367], [441, 365], [489, 372], [640, 369], [658, 368], [932, 294], [955, 292]];
  const trail = [0, 1, 2, 3, 4, 5];
  const markup = `
<i class="gb-l mc-star"></i>
<div class="gb-w mc-lights">${lights.map((_, i) => `<i class="gb-l mc-l mc-l${i}"></i>`).join('')}</div>
<i class="gb-l mc-pf mc-pf1"></i>
${trail.map(k => `<div class="gb-w mc-tx${k}"><div class="gb-w mc-ty${k}">${star(`mc-tw mc-tw${k}`, '#ffe3a3')}</div></div>`).join('')}
<div class="gb-w mc-px"><div class="gb-w mc-py"><div class="gb-l mc-sl"><div class="gb-w mc-tilt"><img class="mc-img" src="${inline('sleigh.png')}" alt=""></div><div class="gb-w mc-ts"><div class="gb-l mc-sj"><img class="mc-img mc-santa" src="${inline('santa.png')}" alt=""></div></div><div class="gb-w mc-tilt"><img class="mc-img" src="${inline('sleigh-front.png')}" alt=""></div></div></div></div>
<div class="gb-l mc-g"><img class="mc-img" src="${inline('badge.png')}" alt=""><div class="gb-l mc-gp"><img class="mc-img mc-glow" src="${inline('glow.png')}" alt=""></div></div>
<i class="gb-l mc-pf mc-pf2"></i>`;

  // Santa springs out with the upward speed his leap starts with, from rest, after a crouch.
  const start = { x: SLEIGH.x + sleighOffset(LEAP).x + SEAT.x, y: SLEIGH.y + sleighOffset(LEAP).y + SEAT.y - RISE };
  const fall = LAND.y - start.y;
  const up = -2 * APEX - 2 * Math.sqrt(APEX * APEX + APEX * fall);
  const riseSeconds = (2 * RISE * LEAP_SECONDS) / -up;
  const dipStart = LEAP - riseSeconds - DIP.seconds;
  // Horizontally he leaves with the sleigh's speed and slows to a stop over the chimney.
  const sleighSpeed = 620 / ((1 - TURN) * SLEIGH_SECONDS);
  const ease = (sleighSpeed * LEAP_SECONDS) / (start.x - LAND.x);
  const landed = LEAP + LEAP_SECONDS;
  const dropStart = landed + SETTLE_SECONDS;
  const gone = dropStart + DROP.seconds;

  // Santa's offset from his seat (scene units): within the sleigh until the leap, then
  // his path over the village minus wherever the sleigh has moved since.
  const offset = (t: number) => {
    if (t <= LEAP - riseSeconds) return { x: 0, y: DIP.depth * Math.sin((Math.PI * (t - dipStart)) / DIP.seconds) ** 2 };
    if (t <= LEAP) return { x: 0, y: -RISE * ((t - LEAP + riseSeconds) / riseSeconds) ** 2 };
    let at: { x: number; y: number };
    if (t <= landed) {
      // Clamped: a sample at touchdown can land a rounding error past it, and (1 - s) ** ease is NaN below zero.
      const s = Math.min((t - LEAP) / LEAP_SECONDS, 1);
      at = { x: start.x + (LAND.x - start.x) * (1 - (1 - s) ** ease), y: start.y + up * s + (fall - up) * s * s };
    } else {
      at = { x: LAND.x, y: LAND.y + DROP.distance * Math.min(Math.max((t - dropStart) / DROP.seconds, 0), 1) ** 2 };
    }
    const sleigh = sleighOffset(t);
    return { x: at.x - (SLEIGH.x + sleigh.x + SEAT.x), y: at.y - (SLEIGH.y + sleigh.y + SEAT.y) };
  };
  // One unhurried forward somersault (at most about 13° per 60 Hz frame), upright again
  // before touchdown, then a squash on the snow.
  const pose = (t: number) => {
    const turn = -360 * smoothstep(((t - LEAP) / LEAP_SECONDS - 0.04) / 0.84);
    const w = Math.min(Math.max((t - landed) / SETTLE_SECONDS, 0), 1);
    const squash = t < landed ? 0 : 0.2 * (1 - w) ** 2 * Math.cos(3 * Math.PI * w);
    const [sx, sy] = [1 + 0.6 * squash, 1 - squash];
    return `translateY(${fixed(((1 - sy) / 2) * 100)}%) rotate(${fixed(turn)}deg) scale(${+sx.toFixed(3)},${+sy.toFixed(3)})`;
  };
  const santaKeyframes = sampled(frames(dipStart, LEAP - riseSeconds, LEAP, landed, dropStart, gone), t => {
    const { x, y } = offset(t);
    return `translate(${fixed((x / SANTA.w) * 100)}%,${fixed((y / SANTA.h) * 100)}%)`;
  });
  const poseKeyframes = sampled(frames(LEAP, landed, dropStart, gone), pose);
  const tiltKnots = [...Array.from({ length: 17 }, (_, i) => i / 16), TURN].sort((a, b) => a - b);
  const sleighTilt = sampled(tiltKnots, u => `rotate(${+tiltAt(u).toFixed(2)}deg)`);
  const santaTilt = sampled(tiltKnots.filter(u => u <= TURN), u => `rotate(${+tiltAt(u).toFixed(2)}deg)`);
  const bob = (LEAP - SLEIGH_START) / 2;
  const css = `
.gb-scene{background:#3b4c9b url(${inline('backdrop-lqip.jpg')}) 0 0/100% 100% no-repeat}
.mc-star{${around(585, 340, 70)};${glow('255,214,120', 0.95)};animation:gb-amb-star 1.6s ease-in-out infinite}
.mc-l{${glow('255,198,110')}}${lights.map(([x, y], i) => `.mc-l${i}{${around(x, y, 70)}}`).join('')}
.mc-tw{${around(1257, 105, 16)};opacity:0}
.mc-sl{${at(SLEIGH.x, SLEIGH.y, SLEIGH.w, SLEIGH.h)}}
.mc-img{display:block;width:100%;height:auto}
.mc-sj{left:${pct((SEAT.x / SLEIGH.w) * 100)};top:${pct((SEAT.y / SLEIGH.h) * 100)};width:${pct((SANTA.w / SLEIGH.w) * 100)};height:${pct((SANTA.h / SLEIGH.h) * 100)}}
.mc-g{left:10.06%;top:48.04%;width:18.29%;transform-origin:50% 92.8%}
.mc-gp{left:0;top:0;width:100%;animation:gb-amb-pulse 2.8s ease-in-out infinite}
.mc-pf{${glow('236,239,246', 0.95)};opacity:0}
/* The landing spray sits behind Santa, so it never veils him; the chimney's snow hides its lower half. */
.mc-pf1{${around(LAND.x + 19, LAND.y + SANTA.h, 64, 40)}}.mc-pf2{${around(237, 240, 90)}}
@keyframes gb-amb-star{0%,100%{opacity:.55;transform:scale(.85)}50%{opacity:1;transform:scale(1.12)}}
@keyframes gb-amb-pulse{0%,100%{opacity:1}50%{opacity:.72}}
${sequence(
  {
    ...SHARED_FRAMES,
    'mc-px': `0%{transform:translateX(0)}${TURN * 100}%{transform:translateX(-74%)}100%{transform:translateX(-136%)}`,
    'mc-py': `0%{transform:translateY(0)}${TURN * 100}%{transform:translateY(13%)}100%{transform:translateY(-8%)}`,
    // Two gentle bobs that come to rest at the leap.
    'mc-bob': '0%{transform:translateY(0)}50%{transform:translateY(-4%)}100%{transform:translateY(0)}',
    'mc-tilt': sleighTilt,
    // Santa tilts with the sleigh until the leap, where the sleigh is level, and then stays level.
    'mc-ts': santaTilt,
    'mc-sj': santaKeyframes,
    'mc-santa': poseKeyframes,
    'mc-puff': '0%{opacity:0;transform:scale(.2)}18%{opacity:.95}100%{opacity:0;transform:translateY(-40%) scale(1.6)}',
    out: 'from{opacity:1}to{opacity:0}',
  },
  [
    ['.mc-px', `mc-px ${SLEIGH_SECONDS}s ${SLEIGH_START}s linear`],
    ['.mc-py', `mc-py ${SLEIGH_SECONDS}s ${SLEIGH_START}s ease-in-out`],
    ['.mc-sl', `mc-bob ${+bob.toFixed(5)}s ${SLEIGH_START}s ease-in-out 2`],
    ['.mc-tilt', `mc-tilt ${SLEIGH_SECONDS}s ${SLEIGH_START}s linear`],
    ['.mc-ts', `mc-ts ${+(TURN * SLEIGH_SECONDS).toFixed(5)}s ${SLEIGH_START}s linear`],
    ...trail.flatMap((k): Step[] => {
      const delay = +(0.3 + 0.07 * (k + 1)).toFixed(2);
      return [
        [`.mc-tx${k}`, `mc-px 2.35s ${delay}s linear`],
        [`.mc-ty${k}`, `mc-py 2.35s ${delay}s ease-in-out`],
        [`.mc-tw${k}`, `trail 2.35s ${delay}s linear`],
      ];
    }),
    // Santa hides once he is inside the chimney, before GB squashes and could reveal him.
    ['.mc-sj', `mc-sj ${+(gone - dipStart).toFixed(4)}s ${+dipStart.toFixed(4)}s linear`, `out .01s ${+gone.toFixed(4)}s linear`],
    ['.mc-santa', `mc-santa ${+(gone - LEAP).toFixed(4)}s ${+LEAP.toFixed(4)}s linear`],
    ['.mc-pf1', `mc-puff .7s ${+landed.toFixed(3)}s ease-out`],
    ['.mc-pf2', `mc-puff .9s ${+(gone - 0.04).toFixed(3)}s ease-out`],
    ['.mc-g', `squash .65s ${+gone.toFixed(3)}s ease-out`],
    ['.mc-glow', `on .9s ${+(gone + 0.07).toFixed(3)}s ease-out`],
    ...lights.map((_, i): Step => [`.mc-l${i}`, `on .6s ${+(gone + 0.2 + i * 0.11).toFixed(3)}s ease-out`]),
    ['.gb-pill', 'pill 4.9s 0s ease-out'],
  ]
)}`;
  return { assets: ['backdrop.jpg', 'header.gif'], markup, css, seconds: 4.9, driftStart: 0 };
}

// Dot positions for the fireworks (scene units, centred on each burst).
const SPARKS: Record<string, string> = {
  "1":
    "M12 46h0M-32 -39h0M0 -33h0M-18 -37h0M-27 39h0M1 0h0M-24 48h0M0 -10h0M-1 35h0M-12 41h0M-6 -48h0M13 6h0M-21 -49h0M-5 -18h0M9 37h0M10 -3h0M36 41h0M13 22h0M1 12h0M-7 29h0M-2 48h0M26 48h0M-13 -44h0M-6 6h0M5 -25h0M8 -40h0M12 -28h0M3 26h0M-30 -48h0M17 39h0M27 39h0M11 -20h0M-7 -30h0M-16 48h0M2 -46h0M11 -11h0M-24 -42h0M36 50h0M7 17h0M10 -52h0M-19 37h0M-6 19h0M-4 -40h0M-7 -5h0M12 30h0M4 43h0M4 -17h0",
  "2":
    "M21 -31h0M19 49h0M-15 45h0M14 -10h0M-29 -50h0M-11 13h0M-36 -35h0M0 10h0M16 -19h0M-20 23h0M33 -24h0M-17 -44h0M26 -15h0M14 -41h0M-33 44h0M-10 24h0M16 42h0M14 -28h0M-31 35h0M6 -42h0M-5 -50h0M-7 45h0M0 50h0M12 1h0M-2 20h0M22 2h0M23 -43h0M-23 44h0M-15 35h0M-2 -41h0M14 9h0M8 -51h0M-29 27h0M-29 51h0M3 1h0M-33 -43h0M25 40h0M32 50h0M5 44h0M-20 -52h0M31 -33h0M22 -8h0M8 15h0M34 38h0M-6 37h0M17 -49h0M-23 -38h0M2 37h0M30 -8h0M23 -23h0M11 50h0M-23 33h0M9 -34h0M-37 51h0M-12 -53h0M10 37h0M-20 51h0M34 -16h0M-10 -41h0M7 -6h0",
  "3":
    "M18 -46h0M-11 1h0M32 -35h0M24 -32h0M17 1h0M-26 -47h0M29 -17h0M21 33h0M-29 38h0M3 46h0M1 0h0M-18 -42h0M20 -15h0M7 -40h0M5 -7h0M-32 46h0M-15 43h0M-1 39h0M13 37h0M12 -21h0M-6 -5h0M25 45h0M30 28h0M-9 -47h0M-15 -52h0M14 -36h0M35 15h0M-13 -8h0M7 -49h0M14 10h0M26 6h0M23 -40h0M15 25h0M-16 52h0M21 20h0M-38 41h0M0 -46h0M16 46h0M-34 -39h0M19 -26h0M13 -9h0M33 -26h0M-6 46h0M9 0h0M28 -46h0M30 39h0M-19 3h0M-24 48h0M27 14h0M6 7h0M-34 -48h0M-4 -53h0M36 23h0M-20 -5h0M9 51h0",
  "2027":
    "M-43 -56h0M-51 -49h0M62 -56h0M174 4h0M-154 -3h0M42 -49h0M-185 17h0M-148 -14h0M55 -47h0M159 49h0M-198 44h0M-29 3h0M-158 42h0M-99 -3h0M-98 19h0M-211 53h0M-169 -3h0M-183 -59h0M87 -31h0M33 -49h0M82 -16h0M-16 20h0M170 51h0M-187 56h0M-154 54h0M68 -39h0M188 -3h0M-14 -19h0M-34 36h0M63 46h0M30 55h0M-39 -31h0M-75 -43h0M171 -57h0M-162 10h0M213 -39h0M-32 -15h0M80 44h0M-191 -55h0M-176 8h0M-198 32h0M190 9h0M-86 23h0M-192 25h0M-28 13h0M167 27h0M-43 40h0M185 -49h0M-91 9h0M199 -32h0M-161 -42h0M24 -46h0M-205 38h0M-22 -2h0M68 4h0M179 26h0M-85 -41h0M-159 -22h0M-81 46h0M37 27h0M94 42h0M73 -32h0M74 55h0M85 56h0M-32 -46h0M170 42h0M-147 -33h0M151 57h0M206 -50h0M-59 54h0M196 -6h0M-215 -44h0M-175 22h0M-156 -32h0M45 -59h0M29 39h0M74 -55h0M194 -44h0M-35 24h0M-145 -48h0M-73 -58h0M134 -52h0M-22 -29h0M173 18h0M-23 -13h0M52 51h0M-164 -13h0M188 -58h0M-63 -57h0M46 23h0M-79 30h0M-100 -34h0M-98 31h0M-31 45h0M-85 -10h0M-26 31h0M182 17h0M-52 -58h0M-84 4h0M-98 -22h0M202 -23h0M21 48h0M-140 42h0M72 -10h0M-167 -51h0M186 -24h0M-176 -45h0M-90 45h0M174 -46h0M-67 -47h0M215 -54h0M41 57h0M-44 50h0M42 42h0M208 -32h0M155 -53h0M-94 -46h0M-203 -48h0M199 -58h0M-73 42h0M176 35h0M64 14h0M-25 -38h0M62 57h0M141 -58h0M-172 45h0M56 17h0M-85 -54h0M203 -41h0M48 34h0M-190 47h0M-137 55h0M96 -32h0M-185 -47h0M-87 34h0M-200 -56h0M-155 -52h0M-183 42h0M93 51h0M-162 -58h0M77 -43h0M94 -16h0M185 -11h0M-93 -29h0M-68 53h0M-218 44h0M-78 56h0M-34 -5h0M-148 -24h0M-93 -14h0M160 -43h0M-182 28h0M141 -43h0M-14 3h0M78 -2h0M47 12h0M-30 -26h0M-178 53h0M89 -6h0M19 -53h0M-201 52h0M-36 53h0M54 -59h0M-42 -45h0M-167 55h0M27 30h0M-86 -23h0M75 9h0M-82 13h0M91 -49h0M80 -26h0M56 5h0M-51 45h0M-175 -56h0M-138 -30h0M-149 46h0M-52 59h0M203 -14h0M-100 7h0M160 33h0M-205 26h0M63 -3h0M85 -40h0M178 -4h0M-17 30h0M-139 -19h0M-214 -55h0M20 57h0M-79 -33h0M-152 -40h0M-191 37h0M18 38h0M-22 40h0M-19 10h0M-212 32h0M83 -54h0M-169 -39h0M65 -47h0M-195 17h0M150 -46h0M-105 -13h0M-169 15h0M95 -41h0M55 43h0M27 -56h0M192 -16h0M162 57h0M-194 -47h0M-63 46h0M74 -19h0M-36 9h0M-14 -8h0M166 -50h0M218 -46h0M-25 22h0M55 27h0M35 47h0M-142 -40h0M19 -39h0M162 -58h0M183 4h0M36 -57h0M-146 57h0M-105 14h0M-97 40h0M191 -35h0M-185 8h0M-90 -3h0M-219 56h0M71 43h0",
  "2027-tw":
    "M-43 -56h0M-154 -3h0M55 -47h0M-158 42h0M-169 -3h0M82 -16h0M-154 54h0M-34 36h0M-75 -43h0M-32 -15h0M-198 32h0M-28 13h0M-91 9h0M-205 38h0M-85 -41h0M94 42h0M-32 -46h0M206 -50h0M-175 22h0M74 -55h0M-73 -58h0M-23 -13h0M-63 -57h0M-98 31h0M182 17h0M202 -23h0M-167 -51h0M174 -46h0M-44 50h0M-94 -46h0M176 35h0M141 -58h0M203 -41h0M96 -32h0M-155 -52h0M77 -43h0M-68 53h0M-148 -24h0M141 -43h0M-30 -26h0M-201 52h0M-167 55h0M-82 13h0M-51 45h0M-52 59h0M-205 26h0M-17 30h0M-79 -33h0M-22 40h0M-169 -39h0M-105 -13h0M27 -56h0M-63 46h0M166 -50h0M35 47h0M183 4h0M-97 40h0M-219 56h0",
  "ring-a":
    "M47 1h0M60 2h0M71 2h0M90 3h0M36 10h0M55 16h0M65 18h0M72 21h0M44 28h0M57 36h0M66 42h0M80 51h0M26 31h0M33 39h0M45 54h0M47 56h0M18 42h0M27 61h0M33 75h0M34 79h0M5 40h0M6 52h0M8 62h0M9 75h0M-7 40h0M-10 57h0M-12 68h0M-15 86h0M-18 41h0M-22 52h0M-27 64h0M-31 73h0M-28 35h0M-41 53h0M-48 61h0M-62 79h0M-41 27h0M-51 33h0M-68 45h0M-81 53h0M-41 11h0M-57 16h0M-65 18h0M-85 23h0M-45 -1h0M-54 -1h0M-69 -1h0M-88 -1h0M-45 -13h0M-63 -18h0M-78 -22h0M-90 -25h0M-35 -24h0M-47 -32h0M-55 -38h0M-67 -46h0M-31 -35h0M-41 -47h0M-48 -55h0M-61 -70h0M-21 -47h0M-25 -56h0M-34 -78h0M-36 -82h0M-4 -40h0M-6 -50h0M-8 -71h0M-9 -84h0M5 -43h0M6 -58h0M8 -73h0M9 -81h0M19 -38h0M23 -46h0M29 -57h0M35 -70h0M33 -39h0M41 -48h0M50 -60h0M62 -74h0M39 -23h0M48 -28h0M61 -36h0M75 -44h0M46 -13h0M54 -16h0M67 -20h0M81 -24h0",
  "ring-b":
    "M33 0h0M44 0h0M60 0h0M68 0h0M32 12h0M39 15h0M48 18h0M65 25h0M32 24h0M42 32h0M46 35h0M57 43h0M17 31h0M20 38h0M25 47h0M32 59h0M5 33h0M7 49h0M8 54h0M10 67h0M-6 33h0M-9 46h0M-10 54h0M-12 65h0M-19 30h0M-23 36h0M-29 45h0M-37 58h0M-29 27h0M-39 35h0M-42 38h0M-52 47h0M-30 10h0M-44 15h0M-56 19h0M-69 23h0M-35 1h0M-41 1h0M-52 2h0M-64 2h0M-35 -12h0M-45 -16h0M-56 -20h0M-66 -23h0M-29 -23h0M-38 -30h0M-46 -37h0M-53 -42h0M-17 -31h0M-22 -42h0M-26 -49h0M-33 -63h0M-7 -38h0M-10 -51h0M-12 -62h0M-13 -66h0M8 -39h0M10 -48h0M12 -59h0M14 -71h0M19 -36h0M23 -43h0M31 -59h0M33 -63h0M28 -26h0M34 -31h0M47 -43h0M52 -47h0M29 -12h0M43 -17h0M49 -20h0M63 -25h0",
  "ring-c":
    "M35 0h0M44 1h0M57 1h0M27 12h0M37 17h0M45 20h0M20 20h0M29 28h0M38 36h0M13 33h0M18 44h0M24 60h0M1 29h0M1 37h0M1 47h0M-13 30h0M-17 40h0M-21 50h0M-19 19h0M-27 27h0M-38 38h0M-25 11h0M-40 18h0M-46 21h0M-33 1h0M-49 1h0M-60 1h0M-26 -12h0M-36 -16h0M-49 -22h0M-21 -20h0M-31 -30h0M-39 -38h0M-13 -29h0M-20 -45h0M-24 -54h0M0 -33h0M0 -41h0M1 -56h0M10 -26h0M16 -42h0M18 -48h0M23 -22h0M30 -29h0M35 -34h0M34 -13h0M44 -16h0M52 -20h0",
};

interface Rocket {
  cls: string;
  x: number;
  to: number;
  start: number;
}

// Revelion: three rockets count down 3, 2, 1 over Bucharest, GB hops and its
// pompom becomes the last rocket, which bursts into 2027 and sets off the finale.
function newYear(dir: string): HolidayScene {
  const ROCKET_FROM = 410;
  const rockets: Rocket[] = [
    { cls: 'ny-r3', x: 500, to: 120, start: 0.35 },
    { cls: 'ny-r2', x: 500, to: 120, start: 1.3 },
    { cls: 'ny-r1', x: 500, to: 120, start: 2.25 },
    { cls: 'ny-ra', x: 860, to: 190, start: 3.75 },
    { cls: 'ny-rb', x: 240, to: 105, start: 4.05 },
    { cls: 'ny-rc', x: 735, to: 265, start: 4.35 },
  ];
  const rise = 0.32;
  const hero = 3.36;
  const burst = 3.86;
  const trail = [0, 1, 2, 3];
  const markup = `
${rockets.map(r => `<i class="gb-l ny-rocket ${r.cls}"></i>`).join('')}
${sparks('ny-d ny-d3', '-85 -85 170 170', SPARKS['3'], 7)}${sparks('ny-d ny-d2', '-85 -85 170 170', SPARKS['2'], 7)}${sparks('ny-d ny-d1', '-85 -85 170 170', SPARKS['1'], 7)}
${sparks('ny-ring ny-ba', '-105 -105 210 210', SPARKS['ring-a'], 5)}${sparks('ny-ring ny-bb', '-85 -85 170 170', SPARKS['ring-b'], 5)}${sparks('ny-ring ny-bc', '-70 -70 140 140', SPARKS['ring-c'], 5)}
<i class="gb-l ny-flash"></i>
${sparks('ny-yr', '-240 -100 480 200', SPARKS['2027'], 7.5, `<path class="ny-tw" d="${SPARKS['2027-tw']}" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>`)}
${trail.map(k => `<div class="gb-w ny-tx${k}"><div class="gb-w ny-ty${k}">${star(`ny-ts ny-ts${k}`, '#ffd98a')}</div></div>`).join('')}
<div class="gb-l ny-g"><img class="ny-img" src="${dir}badge.png" alt=""><img class="gb-l ny-pom" src="${dir}pompom.png" alt=""></div>
<div class="gb-w ny-hx"><div class="gb-w ny-hy"><img class="gb-l ny-rk" src="${dir}pompom.png" alt=""></div></div>`;
  const css = `
.ny-rocket{width:.6%;height:9%;border-radius:3px;background:linear-gradient(to bottom,rgba(255,246,220,1),rgba(255,205,125,.55) 35%,rgba(255,180,90,0));opacity:0}
${rockets.map(r => `.${r.cls}{left:${pct((r.x - 3) / 10)};top:${pct(ROCKET_FROM / 5)}}`).join('')}
.ny-d,.ny-ring,.ny-yr{opacity:0}
.ny-d{${around(500, 120, 170)}}.ny-d3{color:#ff7aa8}.ny-d2{color:#67e3f2}.ny-d1{color:#ffd166}
.ny-ba{${around(860, 190, 210)};color:#ff7aa8}.ny-bb{${around(240, 105, 170)};color:#67e3f2}.ny-bc{${around(735, 265, 140)};color:#b48cff}
.ny-yr{${around(560, 120, 480, 200)};color:#ffd36b}
.ny-tw{animation:gb-amb-twinkle .45s steps(2) infinite}
.ny-flash{${around(560, 120, 260)};${glow('255,246,220', 0.9)};opacity:0}
.ny-ts{${around(191.4, 229.3, 14)};opacity:0}
.ny-g{left:2.93%;top:46.45%;width:18.35%;transform-origin:50% 93.5%}
.ny-img{display:block;width:100%;height:auto}
.ny-pom{left:79.32%;top:7.22%;width:18.04%}
.ny-rk{${at(174.85, 213.75, 33.1)};opacity:0}
@keyframes gb-amb-twinkle{0%{opacity:1}100%{opacity:.15}}
${sequence(
  {
    ...SHARED_FRAMES,
    ...Object.fromEntries(
      rockets.map(r => [
        r.cls,
        `0%{opacity:0;transform:translateY(0)}12%{opacity:1}85%{opacity:1}100%{opacity:0;transform:translateY(${pct(((r.to - ROCKET_FROM) / 45) * 100)})}`,
      ])
    ),
    'ny-digit': '0%{opacity:0;transform:scale(.15)}6%{opacity:1}34%,70%{opacity:1;transform:scale(1)}100%{opacity:0;transform:translateY(6%) scale(1)}',
    'ny-ring': '0%{opacity:0;transform:scale(.1)}5%{opacity:1}30%,60%{opacity:1;transform:scale(1)}100%{opacity:0;transform:translateY(8%) scale(1)}',
    'ny-year': '0%{opacity:0;transform:scale(.08)}4%{opacity:1}18%,72%{opacity:1;transform:translateY(0) scale(1)}100%{opacity:0;transform:translateY(12%) scale(1)}',
    'ny-flash': '0%{opacity:0;transform:scale(.2)}15%{opacity:.85}100%{opacity:0;transform:scale(1.3)}',
    'ny-hop': '0%{transform:translateY(0) scale(1,1)}22%{transform:translateY(0) scale(1.08,.9)}55%{transform:translateY(-9%) scale(.95,1.07)}82%{transform:translateY(0) scale(1.03,.97)}100%{transform:translateY(0) scale(1,1)}',
    'ny-pom': '0%{opacity:1;transform:scale(1)}2%{opacity:0;transform:scale(1)}80%{opacity:0;transform:scale(0)}81%{opacity:1;transform:scale(0);animation-timing-function:ease-out}90%{transform:scale(1.25)}95%{transform:scale(.92)}100%{opacity:1;transform:scale(1)}',
    'ny-hx': 'from{transform:translateX(0)}to{transform:translateX(36.86%)}',
    'ny-hy': 'from{transform:translateY(0)}to{transform:translateY(-21.86%)}',
    'ny-rk': '0%{opacity:0;transform:scale(1)}2%{opacity:1}88%{opacity:1}100%{opacity:0;transform:scale(.5)}',
  },
  [
    ...rockets.map((r): Step => [`.${r.cls}`, `${r.cls} ${rise}s ${r.start}s cubic-bezier(.2,.6,.4,1)`]),
    ['.ny-d3', `ny-digit 1s ${rockets[0].start + rise}s ease-out`],
    ['.ny-d2', `ny-digit 1s ${rockets[1].start + rise}s ease-out`],
    ['.ny-d1', `ny-digit 1s ${rockets[2].start + rise}s ease-out`],
    ['.ny-g', `ny-hop .5s ${hero - 0.26}s ease-in-out`],
    ['.ny-pom', `ny-pom 3.4s ${hero}s linear`],
    ['.ny-hx', `ny-hx .5s ${hero}s linear`],
    ['.ny-hy', `ny-hy .5s ${hero}s cubic-bezier(.2,.7,.35,1)`],
    ['.ny-rk', `ny-rk .5s ${hero}s linear`],
    ...trail.flatMap((k): Step[] => {
      const delay = +(hero + 0.035 * (k + 1)).toFixed(3);
      return [
        [`.ny-tx${k}`, `ny-hx .5s ${delay}s linear`],
        [`.ny-ty${k}`, `ny-hy .5s ${delay}s cubic-bezier(.2,.7,.35,1)`],
        [`.ny-ts${k}`, `trail .5s ${delay}s linear`],
      ];
    }),
    ['.ny-flash', `ny-flash .6s ${burst - 0.02}s ease-out`],
    ['.ny-yr', `ny-year 2.9s ${burst}s cubic-bezier(.2,.8,.3,1)`],
    ['.ny-ba', `ny-ring 1.5s ${+(rockets[3].start + rise).toFixed(2)}s ease-out`],
    ['.ny-bb', `ny-ring 1.5s ${+(rockets[4].start + rise).toFixed(2)}s ease-out`],
    ['.ny-bc', `ny-ring 1.5s ${+(rockets[5].start + rise).toFixed(2)}s ease-out`],
    ['.gb-pill', 'pill 6.8s 0s ease-out'],
  ]
)}`;
  return { assets: ['backdrop.jpg', 'badge.png', 'pompom.png', 'header.gif'], markup, css, seconds: 6.8, driftStart: burst };
}

export const HOLIDAY_SCENES = {
  'first-snow': firstSnow,
  'mos-craciun': mosCraciun,
  'new-year': newYear,
} as const;
