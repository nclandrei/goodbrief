// One link scheme for sharing, used by the email template, the /distribuie page,
// the /r redirect function and the signup form. Every tracked link has the form
// https://goodbrief.ro/r/<week>/<channel>; the redirect counts the click by
// edition and channel only (no email, IP or per-reader identifier).

export const SITE_URL = 'https://goodbrief.ro';

/** Links placed in the email itself. */
export const EMAIL_CHANNELS = ['middle', 'end', 'forward'] as const;
/** Links a reader sends to someone else from the share page. */
export const SHARE_CHANNELS = ['link', 'whatsapp', 'facebook', 'telegram', 'linkedin', 'x', 'email', 'app'] as const;

export type EmailChannel = (typeof EMAIL_CHANNELS)[number];
export type ShareChannel = (typeof SHARE_CHANNELS)[number];
export type SharingChannel = EmailChannel | ShareChannel;

const WEEK_ID = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;

export function isWeekId(value: unknown): value is string {
  return typeof value === 'string' && WEEK_ID.test(value);
}

export function isEmailChannel(value: unknown): value is EmailChannel {
  return (EMAIL_CHANNELS as readonly unknown[]).includes(value);
}

export function isShareChannel(value: unknown): value is ShareChannel {
  return (SHARE_CHANNELS as readonly unknown[]).includes(value);
}

export function trackedLink(weekId: string, channel: SharingChannel, origin = SITE_URL): string {
  return `${origin}/r/${weekId}/${channel}`;
}

/**
 * Archive page of the edition for a draft week. Editions go out on the Monday
 * after their ISO week (see getIssuePublicationMonday in scripts/lib/newsletter-week.ts);
 * this copy uses UTC so it gives the same date inside a Cloudflare Function.
 */
export function issuePath(weekId: string): string {
  const [year, week] = weekId.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week1Monday = Date.UTC(year, 0, 4 - ((jan4.getUTCDay() || 7) - 1));
  const sendMonday = new Date(week1Monday + week * 7 * 86_400_000);
  return `/issues/${sendMonday.toISOString().slice(0, 10)}-issue/`;
}

export interface SignupSource {
  utmSource?: unknown;
  utmMedium?: unknown;
  utmCampaign?: unknown;
  referrer?: unknown;
}

/**
 * Analytics Engine blobs for a new signup: [event, week, channel, referrer host, agent],
 * the same columns the /r redirect writes. Only allow-listed values are kept, so a
 * crafted request cannot store arbitrary text, and nothing identifies the subscriber.
 */
export function signupBlobs(source: SignupSource | undefined): string[] {
  const utmSource = source?.utmSource;
  const channel = isEmailChannel(utmSource) || isShareChannel(utmSource) ? utmSource : utmSource ? 'other' : 'direct';
  const week = isWeekId(source?.utmCampaign) ? source.utmCampaign : '';
  const host = typeof source?.referrer === 'string' ? source.referrer.toLowerCase().replace(/^www\./, '') : '';
  const referrer = /^[a-z0-9.-]{1,100}$/.test(host) && host !== 'goodbrief.ro' ? host : '';
  return ['signup', week, channel, referrer, 'human'];
}

export const SHARE_TEXT = 'Good Brief: vești bune din România, într-un email scurt, în fiecare luni. Uite ediția din această săptămână:';
export const SHARE_SUBJECT = 'Cred că o să-ți placă Good Brief';

/** Where each share-page button sends the reader, carrying a link that credits that channel. */
export function shareTargets(linkFor: (channel: ShareChannel) => string): Record<Exclude<ShareChannel, 'link' | 'app'>, string> {
  const enc = encodeURIComponent;
  return {
    whatsapp: `https://wa.me/?text=${enc(`${SHARE_TEXT} ${linkFor('whatsapp')}`)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(linkFor('facebook'))}`,
    telegram: `https://t.me/share/url?url=${enc(linkFor('telegram'))}&text=${enc(SHARE_TEXT)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(linkFor('linkedin'))}`,
    x: `https://x.com/intent/post?text=${enc(SHARE_TEXT)}&url=${enc(linkFor('x'))}`,
    email: `mailto:?subject=${enc(SHARE_SUBJECT)}&body=${enc(`${SHARE_TEXT}\n\n${linkFor('email')}`)}`,
  };
}
