import { createHash } from 'node:crypto';
import type {
  ArticleCategory,
  NewsletterDraft,
  NewsletterTheme,
  ProcessedArticle,
  WrapperCopy,
} from '../types.js';
import { getArticleDisplayTitle } from './article-title.js';
import { getNewsletterSectionOrder, MAX_SENDABLE_ARTICLE_COUNT } from './newsletter-policy.js';
import {
  HOLIDAY_SCENE_IDS,
  holidayImageUrl,
  isHolidayScene,
  renderHolidayHero,
  renderHolidayStageOpen,
  renderHolidayStyle,
  type HolidaySceneId,
} from './holiday-themes.js';
import { compareWeekIds } from './newsletter-week.js';
import { trackedLink } from '../../src/lib/sharing.js';

export const NEWSLETTER_SUBJECT = 'Good Brief – Your weekly dose de vești bune';
export const NEWSLETTER_DELIVERY_HASH_VERSION = 'goodbrief-delivery-v1';
// Earlier editions keep the HTML their editor approved, so their delivery locks still match.
export const SHARING_START_WEEK = '2026-W51';

export interface GroupedArticles {
  'local-heroes': ProcessedArticle[];
  wins: ProcessedArticle[];
  'green-stuff': ProcessedArticle[];
  'quick-hits': ProcessedArticle[];
}

export interface NewsletterEmail {
  subject: string;
  html: string;
  deliverySha256: string;
  articles: ProcessedArticle[];
  grouped: GroupedArticles;
}

export function groupArticlesByCategory(
  articles: ProcessedArticle[]
): GroupedArticles {
  const groups: GroupedArticles = {
    'local-heroes': [],
    wins: [],
    'green-stuff': [],
    'quick-hits': [],
  };

  for (const article of articles) {
    const category = article.category as ArticleCategory;
    if (!groups[category]) {
      throw new Error(
        `Article ${article.id} has unsupported newsletter category: ${article.category}`
      );
    }
    groups[category].push(article);
  }

  return groups;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const THEME_HEADER_URL = /^https:\/\/goodbrief\.ro\/email\/themes\/[\w./-]+\.(gif|png|jpg)$/;

function escapeThemeText(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}

export function validateNewsletterTheme(theme: NewsletterTheme): void {
  const { header, palette } = theme;
  if (!theme.id || !theme.name || (!theme.scene && !theme.garland) || !header?.alt) {
    throw new Error(`Theme ${theme.id || '(no id)'} is missing its name, garland or header alt text`);
  }
  if (!THEME_HEADER_URL.test(header.url)) {
    throw new Error(`Theme ${theme.id} header must be hosted under https://goodbrief.ro/email/themes/`);
  }
  // The GIF is the scene's fallback in Gmail and Outlook, so it must be that scene's own render.
  if (theme.scene !== undefined && (!isHolidayScene(theme.scene) || header.url !== holidayImageUrl(theme.scene, 'header.gif'))) {
    throw new Error(`Theme ${theme.id} scene must be one of ${HOLIDAY_SCENE_IDS.join(', ')}, with that scene's header GIF`);
  }
  if (!Number.isInteger(header.width) || !Number.isInteger(header.height) || header.width < 1 || header.height < 1) {
    throw new Error(`Theme ${theme.id} header needs whole-pixel width and height`);
  }
  for (const color of [header.placeholderColor, palette?.page, palette?.accent, palette?.band, palette?.bandText]) {
    if (!HEX_COLOR.test(color ?? '')) throw new Error(`Theme ${theme.id} has an invalid colour: ${color}`);
  }
}

export function renderNewsletterHtml(
  grouped: GroupedArticles,
  copy: WrapperCopy,
  weekId: string,
  firstSection?: ArticleCategory,
  theme?: NewsletterTheme,
  sharing = compareWeekIds(weekId, SHARING_START_WEEK) >= 0
): string {
  if (theme) validateNewsletterTheme(theme);
  const brandGreen = theme?.palette.accent ?? '#3d5f46';
  const darkText = '#1f2937';
  const grayText = '#6b7280';
  const lightGray = '#e5e7eb';
  const bgColor = '#ffffff';
  const pageBackground = theme?.palette.page ?? '#f5f1eb';
  const footerText = theme?.palette.bandText ?? grayText;
  const footerLink = theme?.palette.bandText ?? brandGreen;
  // Keep previously delivered HTML byte-for-byte intact for its approval lock.
  const legacyTagline = compareWeekIds(weekId, '2026-W52') < 0 ? `
              <p style="margin: 0; font-size: 16px; color: ${grayText};">Vești bune din România</p>` : '';
  // A holiday scene plays in CSS where it can; its header GIF, lazy so iOS Mail never
  // fetches it while hidden, stands in for Gmail and Outlook.
  const scene = theme?.scene as HolidaySceneId | undefined;
  // The share card is a pale tint of the accent (10% over white), so it follows the theme.
  const cardColor = '#' + [1, 3, 5]
    .map((i) => Math.round(parseInt(brandGreen.slice(i, i + 2), 16) * 0.1 + 255 * 0.9).toString(16).padStart(2, '0'))
    .join('');
  // One card, shown between the stories and again after the sign-off. The button keeps a
  // fixed 44px line so its text sits centred whatever font the mail app uses.
  const shareCard = (question: string, channel: 'middle' | 'end') => `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" bgcolor="${cardColor}" style="padding: 22px 20px; border-radius: 12px; background-color: ${cardColor};">
                    <p style="margin: 0 0 14px 0; font-size: 16px; font-weight: 600; color: ${darkText}; line-height: 1.4;">${question}</p>
                    <table role="presentation" cellpadding="0" cellspacing="0" align="center">
                      <tr>
                        <td height="44" bgcolor="${brandGreen}" style="height: 44px; padding: 0 26px; border-radius: 22px; background-color: ${brandGreen}; white-space: nowrap;">
                          <a href="${trackedLink(weekId, channel)}" style="display: block; color: #ffffff; font-size: 15px; line-height: 42px; font-weight: 600; text-decoration: none;">Trimite-l unui prieten</a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>`;

  const sectionConfig: Record<
    ArticleCategory,
    { emoji: string; title: string }
  > = {
    'local-heroes': { emoji: '🌱', title: 'LOCAL HEROES' },
    wins: { emoji: '🏆', title: 'WINS' },
    'green-stuff': { emoji: '💚', title: 'GREEN STUFF' },
    'quick-hits': { emoji: '✨', title: 'QUICK HITS' },
  };

  const renderArticle = (article: ProcessedArticle) => `
    <tr>
      <td style="padding: 16px 0;">
        <h3 style="margin: 0 0 8px 0; font-size: 18px; font-weight: bold; color: ${darkText}; line-height: 1.4;">
          ${getArticleDisplayTitle(article)}
        </h3>
        <p style="margin: 0 0 12px 0; font-size: 16px; color: ${darkText}; line-height: 1.6;">
          ${article.summary}
        </p>
        <a href="${article.url}" style="color: ${brandGreen}; font-size: 14px; text-decoration: none;">
          → Citește pe ${article.sourceName}
        </a>
      </td>
    </tr>
  `;

  const renderSection = (
    category: ArticleCategory,
    articles: ProcessedArticle[]
  ) => {
    if (articles.length === 0) return '';
    const config = sectionConfig[category];
    return `
      <tr>
        <td style="padding: 24px 0 8px 0;">
          <h2 style="margin: 0; font-size: 14px; font-weight: 600; color: ${brandGreen}; letter-spacing: 1px; text-transform: uppercase;">
            ${config.emoji} ${config.title}
          </h2>
          <hr style="border: none; border-top: 1px solid ${lightGray}; margin: 8px 0 0 0;">
        </td>
      </tr>
      ${articles.map(renderArticle).join('')}
    `;
  };

  const articleCount =
    grouped['local-heroes'].length +
    grouped.wins.length +
    grouped['green-stuff'].length +
    grouped['quick-hits'].length;

  const sections = getNewsletterSectionOrder(firstSection).map(category => renderSection(category, grouped[category]));
  if (sharing) {
    // The middle card goes after the section break nearest the middle story, never inside a section.
    const order = getNewsletterSectionOrder(firstSection);
    let seen = 0;
    let best: { index: number; distance: number } | undefined;
    order.forEach((category, index) => {
      seen += grouped[category].length;
      const distance = Math.abs(seen - articleCount / 2);
      if (grouped[category].length > 0 && seen < articleCount && (!best || distance < best.distance)) best = { index, distance };
    });
    if (best) {
      sections[best.index] += `
      <tr>
        <td style="padding: 20px 0 8px 0;">${shareCard('Îți place ce citești?', 'middle')}
        </td>
      </tr>`;
    }
  }

  const ending = sharing ? `
          <!-- Sign-off -->
          <tr>
            <td style="padding: 24px 24px 32px 24px;">
              <hr style="border: none; border-top: 1px solid ${lightGray}; margin: 0 0 24px 0;">
              <p style="margin: 0 0 24px 0; font-size: 16px; color: ${darkText}; line-height: 1.6;">
                ${copy.signOff}
              </p>${shareCard('Ți-a plăcut ediția?', 'end')}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding: 20px 24px; background-color: ${theme?.palette.band ?? '#f9fafb'}; border-radius: 0 0 8px 8px;">
              <p style="margin: 0 0 6px 0; font-size: 13px; color: ${footerText}; line-height: 1.5;">
                Primit de la un prieten? <a href="${trackedLink(weekId, 'forward')}" style="color: ${footerLink}; font-weight: 600;">Abonează-te gratuit</a>
              </p>
              <p style="margin: 0; font-size: 12px; color: ${footerText}; line-height: 1.5;">
                <a href="https://goodbrief.ro" style="color: ${footerText};">goodbrief.ro</a> · <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color: ${footerText};">Dezabonare</a>
              </p>
            </td>
          </tr>` : /* Editions before sharing keep the ending their editor approved. */ `
          <!-- Sign-off -->
          <tr>
            <td style="padding: 24px;">
              <hr style="border: none; border-top: 1px solid ${lightGray}; margin: 0 0 24px 0;">
              <p style="margin: 0 0 16px 0; font-size: 16px; color: ${darkText}; line-height: 1.6;">
                ${copy.signOff}
              </p>
              <p style="margin: 0; font-size: 14px; color: ${grayText}; line-height: 1.6;">
                Ai o poveste bună? Reply la acest email sau scrie-ne la <a href="mailto:hello@goodbrief.ro" style="color: ${brandGreen};">hello@goodbrief.ro</a>.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding: 24px; background-color: ${theme?.palette.band ?? '#f9fafb'}; border-radius: 0 0 8px 8px;">
              <p style="margin: 0 0 8px 0; font-size: 14px; color: ${footerText};">
                Good Brief · <a href="https://goodbrief.ro" style="color: ${footerLink};">goodbrief.ro</a>
              </p>
              <p style="margin: 0; font-size: 12px; color: ${footerText};">
                <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color: ${footerText};">Unsubscribe</a>
              </p>
            </td>
          </tr>`;

  return `
<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Good Brief ${weekId}</title>${scene ? renderHolidayStyle(scene) : ''}
</head>
<body style="margin: 0; padding: 0; background-color: ${pageBackground}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <!-- Inbox apps show the first text as the email's description; the filler keeps ornaments and snow out of it. -->
  <div style="display: none; max-height: 0; overflow: hidden; mso-hide: all;">${escapeThemeText(copy.shortSummary)}${'&#847;&zwnj;&nbsp;'.repeat(80)}</div>${scene ? renderHolidayStageOpen(scene) : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: ${pageBackground};">
    <tr>
      <td align="center" style="padding: 32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: ${bgColor}; border-radius: 8px;">
          <!-- Header -->
          <tr>${theme ? `
            <td align="center" style="padding: 0; background-color: ${theme.header.placeholderColor}; border-radius: 8px 8px 0 0;">
              <img ${scene ? 'class="gb-gif" ' : ''}src="${theme.header.url}" alt="${escapeThemeText(theme.header.alt)}" width="${theme.header.width}" height="${theme.header.height}" ${scene ? 'loading="lazy" ' : ''}style="display: block; width: 100%; max-width: ${theme.header.width}px; height: auto; border: 0; border-radius: 8px 8px 0 0; background-color: ${theme.header.placeholderColor};">${scene ? renderHolidayHero(scene, escapeThemeText(theme.header.alt)) : ''}
            </td>${theme.garland || legacyTagline ? `
          </tr>
          <tr>
            <td align="center" style="padding: 18px 24px 8px 24px;">${theme.garland ? `
              <p style="margin: ${legacyTagline ? '0 0 12px 0' : '0'}; font-size: 16px; color: ${brandGreen}; letter-spacing: 4px;">${escapeThemeText(theme.garland)}</p>` : ''}${legacyTagline}
            </td>` : ''}` : `
            <td align="center" style="padding: 32px 24px 16px 24px;">
              <img src="https://goodbrief.ro/logo.png" alt="Good Brief" width="120" style="display: block;${legacyTagline ? ' margin-bottom: 8px;' : ''}">${legacyTagline}
            </td>`}
          </tr>

          <!-- Intro -->
          <tr>
            <td style="padding: 16px 24px 24px 24px;">
              <p style="margin: 0 0 12px 0; font-size: 18px; color: ${darkText}; line-height: 1.6;">
                ${copy.greeting}
              </p>
              <p style="margin: 0; font-size: 16px; color: ${darkText}; line-height: 1.6;">
                ${copy.intro}
              </p>
              <p style="margin: 12px 0 0 0; font-size: 14px; color: ${grayText};">
                ${articleCount} știri, sub 5 minute.
              </p>
            </td>
          </tr>

          <!-- Articles -->
          <tr>
            <td style="padding: 0 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                ${sections.join('\n                ')}
              </table>
            </td>
          </tr>
${ending}
        </table>
      </td>
    </tr>
  </table>${scene ? '\n  </div>' : ''}
</body>
</html>
  `.trim();
}

export function getNewsletterDeliverySha256(
  subject: string,
  html: string
): string {
  return createHash('sha256')
    .update(`${NEWSLETTER_DELIVERY_HASH_VERSION}\0${subject}\0${html}`)
    .digest('hex');
}

export function buildNewsletterEmail(draft: NewsletterDraft): NewsletterEmail {
  if (!draft.wrapperCopy) {
    throw new Error(
      `Draft ${draft.weekId} is missing stored wrapper copy; refusing nondeterministic newsletter delivery.`
    );
  }

  const articles = draft.selected.slice(0, MAX_SENDABLE_ARTICLE_COUNT);
  const grouped = groupArticlesByCategory(articles);
  const html = renderNewsletterHtml(grouped, draft.wrapperCopy, draft.weekId, draft.firstSection, draft.theme);

  return {
    subject: NEWSLETTER_SUBJECT,
    html,
    deliverySha256: getNewsletterDeliverySha256(NEWSLETTER_SUBJECT, html),
    articles,
    grouped,
  };
}
