import { isEmailChannel, isShareChannel, isWeekId, issuePath } from '../../../src/lib/sharing';

interface Env {
  ASSETS: Fetcher;
  // Optional so a deploy or local preview without the binding still redirects.
  SHARING?: AnalyticsEngineDataset;
}

// Link-preview crawlers (WhatsApp, Facebook...) and mail scanners fetch shared links
// without a person behind them. Their clicks are kept but labelled, so reports can drop them.
const AUTOMATED_AGENT = /bot|crawl|spider|preview|externalhit|whatsapp|telegram|slack|discord|linkedin|skype|curl|wget|python|headless|scanner|proofpoint|mimecast|barracuda|safelinks/i;

export function agentKind(request: Request): 'human' | 'bot' {
  return request.method !== 'GET' || AUTOMATED_AGENT.test(request.headers.get('User-Agent') ?? '') ? 'bot' : 'human';
}

function redirect(location: URL): Response {
  return new Response(null, { status: 302, headers: { Location: location.toString(), 'Cache-Control': 'no-store' } });
}

export const onRequest: PagesFunction<Env> = async ({ request, env, params }) => {
  const origin = new URL(request.url).origin;
  const week = params.week;
  const channel = params.channel;

  if (!isWeekId(week) || !(isEmailChannel(channel) || isShareChannel(channel))) {
    return redirect(new URL('/', origin));
  }

  let target: URL;
  if (channel === 'middle' || channel === 'end') {
    target = new URL(`/distribuie?editia=${week}`, origin);
  } else if (channel === 'forward') {
    target = new URL(`/?utm_source=forward&utm_medium=email&utm_campaign=${week}#subscribe`, origin);
  } else {
    // The archive page goes up about half an hour after the Monday send; until then, land on the home page.
    const path = issuePath(week);
    const published = (await env.ASSETS.fetch(new URL(path, origin))).status < 400;
    target = new URL(published ? path : '/', origin);
    target.search = new URLSearchParams({ utm_source: channel, utm_medium: 'share', utm_campaign: week }).toString();
  }

  env.SHARING?.writeDataPoint({
    indexes: [week],
    blobs: [isEmailChannel(channel) ? 'email_click' : 'shared_visit', week, channel, '', agentKind(request)],
    doubles: [1],
  });

  return redirect(target);
};
