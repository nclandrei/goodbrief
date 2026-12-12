---
name: designing-weekly-themes
description: "Proposes three distinct visual themes for a Good Brief newsletter edition, each tied to a verified hook from its send week (a date, a person born that week, a tradition, or the edition's own news), with animated header art, palette and closing line, so the editor can choose one. Use in the Saturday editorial review after the editor proof is delivered, or when asked to theme, decorate or restyle a weekly email. Not for choosing stories or editing article copy."
---

# Designing weekly themes

Each Monday edition can wear its own look. After the stories are final and before the proof is sent, propose three themes; the editor proof carries buttons that switch between them, and the editor chooses one or none; the standard look stays the default. A theme changes only the header art, colours, ornament row and footer closing line. It never changes the stories, their copy, the subject line or the draft's wrapper copy.

## A theme has five parts

- Hook: one sentence on why this look fits this Monday, such as a birthday, a feast, a custom, or an image from this edition's own stories.
- Header art: a looping animated GIF about 3:2 wide that replaces the logo header and shows at 600px wide. The Good Brief logo (a dark green rounded square with a cream "GB" and a smile) is a character in the scene.
- Palette: `page` (email background), `accent` (section headings and links on white), `band` (footer background) and `bandText` (footer text).
- Garland: a short row of 3–7 glyphs under the header, such as `✦ ❄ ✦`.
- Closing: one Romanian footer line, calm, warm and slightly witty in the voice of `COPY_GUIDELINES.md`.

## Find hooks before designing

The reading week runs from the send Monday through the following Sunday. Before you design anything, search the web for at least eight candidate hooks in that week and record them in `candidatesConsidered`:

- Romanian national, cultural and folk days (Dragobete, Mărțișor, Sânziene, Ziua Iei, Ziua Limbii Române, Ziua Culturii Naționale), feasts with folk customs, and international days with a real Romanian angle.
- People born in that reading week, round anniversaries first: Romanian scientists, inventors, artists, writers, architects, athletes and explorers, plus world figures whose work this audience uses or loves.
- Anniversaries of Romanian inventions, discoveries, first flights, landmarks and records.
- A concrete image from this edition's stories: the reopened trail, the returning bison, the new electric tram.
- What Romania looks like outside that week: the season, the weather, the light.

Choose three themes with three different `hookType` values from `person`, `date`, `tradition`, `news`, `season`, so the editor sees three directions, not one idea in three colours. At least one theme is `news`, drawn from a positive story in this edition. Prefer the hook that makes a 25–40-year-old reader think "nu știam asta" or smile over the obvious one; the first idea that comes to mind is usually the one every brand uses that week.

## Verify every fact in a hook

Open a source for every date, birth, anniversary and number in a hook during this run, and record it in `evidence` as `{claim, url}`. For a `news` hook, take numbers from the edition's own source or the primary record, such as the official scoreboard, not from memory or a secondary write-up. Prefer the Romanian or English Wikipedia article plus an institutional page for living customs. Drop a hook whose date does not check out or falls outside the reading week; a wrong birthday in a newsletter of verified good news costs more than a plain theme.

Skip hooks that divide readers or celebrate harm: politicians active in the last 50 years, wartime, Legionary and communist-regime figures, disasters and tragedy anniversaries, and saints framed devotionally rather than through their folk customs. Never build a theme on a sad story or on the edition's weakest story.

## Make the art ambitious

The header carries the whole theme, because Gmail and Outlook drop CSS animation and only the GIF moves. Write `headerArt` as one scene with one main action that loops in 2–5 seconds, and give the logo a role in that action: it rolls, sprouts, is carried, wears a costume, lights up, or its smile changes shape. Name a distinct visual style per theme, such as linocut, Romanian naive painting, cross-stitch from an ie, risograph print, paper cut-out, pixel art or blueprint, so the three options also differ in look.

Weave Romanian motifs in when the hook allows: embroidery patterns, Brâncuși forms, Maramureș gates, painted Bucovina monasteries, the Delta, the Carpathians, a Bucharest tram. Keep them specific and modern, not a souvenir postcard. Generic stock images (snowflakes on blue, confetti, a sunset, a globe, a light bulb, a calendar page) need a hook that makes them specific.

Animate the subject, not the whole picture. Say in `scene` and `motion` that the background stays still and only the logo and its action move, and keep both in the middle band of the square frame. A header where everything moves cannot fit the size budget below.

The first frame must work alone, because Outlook desktop shows only that frame. Put no words in the art other than the logo's "GB", and write `alt` text in Romanian.

## Output

Write `themes/themes.json` in the run directory, shaped like this example (values are illustrative):

```json
{
  "weekId": "2026-W11",
  "sendDate": "2026-03-16",
  "candidatesConsidered": ["18 mar 1906: Traian Vuia zboară cu Vuia I la Montesson, 120 de ani", "..."],
  "themes": [
    {
      "id": "zborul-lui-vuia",
      "name": "Primul salt",
      "hookType": "date",
      "hook": "Pe 18 martie 1906, Traian Vuia a decolat cu un aparat mai greu decât aerul, fără catapultă; miercuri se fac 120 de ani.",
      "evidence": [{ "claim": "Vuia flew Vuia I at Montesson on 18 March 1906", "url": "https://en.wikipedia.org/wiki/Traian_Vuia" }],
      "concept": "Two or three sentences on the look and why it works.",
      "headerArt": {
        "style": "blueprint with chalk annotations",
        "scene": "Painter prompt for the scene, with the logo and the action in the middle band of the frame.",
        "motion": "What moves frame by frame and how the loop returns to frame one.",
        "logoRole": "The GB logo is the cockpit of a canvas monoplane that hops a few metres over a field, its smile turning into a grin at the top of the hop.",
        "alt": "Romanian alt text"
      },
      "palette": { "page": "#e6edf3", "accent": "#1f4e79", "band": "#12324f", "bandText": "#eef4fa" },
      "garland": "✈ · · · ✈",
      "closing": "Romanian footer line, at most 120 characters."
    }
  ]
}
```

Then run `node .agents/skills/designing-weekly-themes/scripts/check-themes.mjs <run-directory>/themes/themes.json` and fix every error it prints. It checks the shape, three distinct hook types, a news theme, evidence URLs, distinct styles and colour contrast: `accent` on white and `bandText` on `band` need at least 4.5:1.

## Keep the header fast

The header is the first thing a reader sees on a phone, so it must draw fast. Each header GIF stays within 300 KB with a first frame within 100 KB, which draws a full first frame in about half a second on a slow mobile connection. Themes add no CSS animation: Gmail drops it anyway, and falling snow or confetti in CSS makes the phone redo the page layout on every frame.

Make each theme's header with painter as an animated GIF from `scene`, `motion` and `logoRole`, 12 frames. Painter's animation mode takes no reference image, so describe the logo in the prompt as above. It returns a 512×512 square whatever ratio you ask for and redraws every frame, so even still parts flicker and the raw file is 1–2 MB. Build the header with `node .agents/skills/designing-weekly-themes/scripts/build-header.mjs <painter.gif> <run-directory>/themes/<id>.gif --top <px>`. It crops a 512×341 band starting `<top>` pixels down, freezes pixels that only flicker, and steps down to 8 or 6 frames and fewer colours until the budget holds. It also writes `<id>.gif.json` with the sizes and a placeholder colour. Choose `<top>` so the logo and the action stay in the band, and look at frame one and a middle frame (`magick <id>.gif -coalesce frame.png`) for clipped subjects or smears. If the script reports the header over budget, ask painter again for a stiller scene with a smaller moving subject. It needs gifsicle (`sudo apt-get install -y gifsicle` if it is missing).

## Show the editor

Theme work happens after `assess-news finish` and before `weekly-review deliver`, because the proof email carries the themes. Themes never block the proof: if they fail, or fewer than 25 minutes remain before the worker deadline in `.amp/assessment-worker.json`, deliver the proof without them and report why.

Render the staged edition in each theme with `npx tsx .agents/skills/designing-weekly-themes/scripts/preview-themes.ts <run-directory>`, screenshot each `themes/preview/<id>.html` at 640px wide in Chromium, and publish the three side by side in one visual artifact titled `Teme <weekId>`. Then preview the proof with `npx tsx scripts/send-independent-proof.ts --week <weekId> --run <run-directory> --dry-run --output /tmp/proof.html`: it must print that the proof includes buttons for the three themes. Open it, click each button, and check that exactly one header and one closing line show each time.

`weekly-review deliver` then sends the single proof with the theme buttons and the headers attached. There is no separate theme email. The buttons work in Apple Mail on iOS and macOS; Gmail and Outlook show the three headers stacked with their names. In your report, link the artifact, name the three themes with their hooks in one line each, say which you would pick and why, and ask the editor to choose.

## Apply the editor's choice

The editor answers in the review thread with the stories and a theme, such as "articolele astea și tema 2". Theme numbers follow the order in `themes.json`, the same order as the buttons in the proof. Apply the theme to the draft before approval with `npm run apply-theme -- --week <weekId> --themes <run-directory>/themes/themes.json --id <id> --header <run-directory>/themes/<id>.gif`; `--clear` restores the standard look. It copies the header to `public/email/themes/<weekId>/` and stores the theme in the draft, so approval locks the stories and the look together. Render the newsletter, check it, and approve only when the editor approves that exact edition. Commit and push the draft together with its header folder: the Sunday send refuses a themed draft whose header is not live on goodbrief.ro. Never apply a theme the editor did not choose.

Keep painter's raw downloads outside the repository, for example in `/tmp`; `themes/` holds only `themes.json`, the built headers and their reports, and the previews.
