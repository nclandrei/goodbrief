/**
 * Sharing and signup counts from the goodbrief_sharing Analytics Engine dataset.
 *
 *   npm run sharing-report -- [--days 30]
 *
 * Needs CLOUDFLARE_ACCOUNT_ID and a CLOUDFLARE_API_TOKEN with "Account Analytics: Read".
 * Rows: email_click (Share/Subscribe clicks inside the email), shared_visit (someone opened
 * a shared link), signup (new subscriber, by where the visit came from). Bot clicks are excluded.
 */
import 'dotenv/config';

const days = Number(process.argv[process.argv.indexOf('--days') + 1]) || 30;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !token) {
  console.error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Account Analytics: Read).');
  process.exit(1);
}

const sql = `
  SELECT blob1 AS event, blob2 AS week, blob3 AS channel, blob4 AS referrer, SUM(_sample_interval) AS count
  FROM goodbrief_sharing
  WHERE timestamp > NOW() - INTERVAL '${days}' DAY AND blob5 = 'human'
  GROUP BY event, week, channel, referrer
  ORDER BY week DESC, event, count DESC
  FORMAT JSON`;

const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
  body: sql,
});
if (!response.ok) {
  console.error(`Analytics Engine query failed (${response.status}): ${await response.text()}`);
  process.exit(1);
}

const { data } = (await response.json()) as { data: Array<Record<string, string | number>> };
console.log(`Good Brief sharing, last ${days} days (people only, no bots)\n`);
if (data.length === 0) console.log('No events yet.');
else console.table(data.map((row) => ({ ...row, count: Number(row.count) })));
