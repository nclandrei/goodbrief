#!/usr/bin/env npx tsx

import 'dotenv/config';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir, platform } from 'os';
import { exec } from 'child_process';
import { Resend } from 'resend';
import type { NewsletterDraft } from './types.js';
import { sendAlert } from './lib/alert.js';
import { resolveProjectRoot } from './lib/project-root.js';
import {
  assertDraftReadyForProduction,
  assertDraftValidated,
  recordDraftTestDelivery,
} from './lib/draft-delivery.js';
import { buildNewsletterEmail } from './lib/newsletter-email.js';
import { getHolidayAssets } from './lib/holiday-themes.js';
import { formatValidationNotesForConsole } from './lib/validation-notes.js';
import {
  createDesiredNewsletterDelivery,
  loadNewsletterDeliveryManifest,
  reconcileNewsletterDelivery,
  ResendNewsletterBroadcastGateway,
  saveNewsletterDeliveryManifest,
} from './lib/newsletter-delivery.js';
import {
  canMutateNewsletterDelivery,
  getNewsletterDeliveryAt,
} from './lib/newsletter-schedule.js';

const ROOT_DIR = resolveProjectRoot(import.meta.url);

// CLI argument parsing
interface CliArgs {
  mode: 'preview' | 'test' | 'send';
  week: string;
  confirm: boolean;
  automated: boolean;
  scheduleAt?: string;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);

  let mode: 'preview' | 'test' | 'send' = 'preview';
  let week = '';
  let confirm = false;
  let automated = false;
  let scheduleAt: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--preview') {
      mode = 'preview';
    } else if (arg === '--test') {
      mode = 'test';
    } else if (arg === '--send') {
      mode = 'send';
    } else if (arg === '--week' && args[i + 1]) {
      week = args[i + 1];
      i++;
    } else if (arg === '--confirm') {
      confirm = true;
    } else if (arg === '--automated') {
      automated = true;
      confirm = true;
    } else if (arg === '--schedule-at' && args[i + 1]) {
      scheduleAt = args[i + 1];
      i++;
    }
  }

  if (!week) {
    console.error('Error: --week argument is required (e.g., --week 2026-W01)');
    process.exit(1);
  }

  if (!/^\d{4}-W\d{2}$/.test(week)) {
    console.error('Error: Invalid week format. Use YYYY-WXX (e.g., 2026-W01)');
    process.exit(1);
  }

  return { mode, week, confirm, automated, scheduleAt };
}

function getDraftPath(weekId: string): string {
  return join(ROOT_DIR, 'data', 'drafts', `${weekId}.json`);
}

// Load draft from data/drafts/
function loadDraft(weekId: string): NewsletterDraft {
  const draftPath = getDraftPath(weekId);

  if (!existsSync(draftPath)) {
    console.error(`Error: Draft not found at ${draftPath}`);
    process.exit(1);
  }

  const content = readFileSync(draftPath, 'utf-8');
  const draft = JSON.parse(content) as NewsletterDraft;
  if (draft.weekId !== weekId) {
    throw new Error(
      `Draft identity mismatch: requested ${weekId}, but ${draftPath} contains ${draft.weekId}.`
    );
  }
  return draft;
}

function saveDraft(weekId: string, draft: NewsletterDraft): void {
  writeFileSync(getDraftPath(weekId), `${JSON.stringify(draft, null, 2)}\n`);
}

// Open file in browser
function openInBrowser(filePath: string): void {
  const os = platform();
  let command: string;

  if (os === 'darwin') {
    command = `open "${filePath}"`;
  } else if (os === 'win32') {
    command = `start "" "${filePath}"`;
  } else {
    command = `xdg-open "${filePath}"`;
  }

  exec(command, (error) => {
    if (error) {
      console.error(`Warning: Could not open browser: ${error.message}`);
      console.log(`Open manually: ${filePath}`);
    }
  });
}

// Preview mode: write HTML and open in browser
async function handlePreview(html: string, weekId: string): Promise<void> {
  const tmp = tmpdir();
  const filePath = join(tmp, `goodbrief-${weekId}-preview.html`);

  writeFileSync(filePath, html);
  console.log(`✓ Preview saved to: ${filePath}`);

  openInBrowser(filePath);
  console.log('✓ Opened preview in browser');
}

// Test mode: send to test email(s)
async function handleTest(
  html: string,
  subject: string
): Promise<{ id: string; sentAt: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('Error: RESEND_API_KEY environment variable is required');
    process.exit(1);
  }

  const testEmailEnv = process.env.TEST_EMAIL;
  if (!testEmailEnv) {
    console.error(
      'Error: TEST_EMAIL environment variable is required for test mode'
    );
    console.error('Set it with: export TEST_EMAIL=your@email.com');
    console.error('For multiple recipients: export TEST_EMAIL="email1@example.com,email2@example.com"');
    process.exit(1);
  }

  const testEmails = testEmailEnv.split(',').map(e => e.trim()).filter(Boolean);

  const resend = new Resend(apiKey);

  console.log(`Sending test email to ${testEmails.join(', ')}...`);

  const { data, error } = await resend.emails.send({
    from: 'Good Brief <buna@goodbrief.ro>',
    replyTo: 'hello@goodbrief.ro',
    to: testEmails,
    subject: `[TEST] ${subject}`,
    html,
  });

  if (error) {
    console.error('Error sending test email:', error);
    process.exit(1);
  }

  if (!data?.id) {
    throw new Error('Resend accepted the test email without returning a message ID');
  }

  console.log(`✓ Test email sent! ID: ${data.id}`);
  return { id: data.id, sentAt: new Date().toISOString() };
}

// Send mode: broadcast to audience
async function handleSend(
  html: string,
  subject: string,
  deliverySha256: string,
  weekId: string,
  confirm: boolean,
  automated: boolean,
  draft: NewsletterDraft,
  scheduledAt?: string
): Promise<void> {
  if (!confirm) {
    console.error(
      'Error: --confirm flag is required to send to all subscribers'
    );
    console.error(
      `Run the Prepare Newsletter Delivery GitHub workflow for ${weekId}.`
    );
    process.exit(1);
  }

  // Only allow sending from GitHub Actions (CI environment)
  const isCI = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
  if (!isCI) {
    console.error('Error: Newsletter can only be sent from GitHub Actions.');
    console.error('This prevents accidental sends outside the scheduled Monday delivery.');
    console.error('');
    console.error('Use --preview or --test mode for local testing.');
    process.exit(1);
  }

  if (!automated) {
    console.error('Error: --automated flag is required when running in CI.');
    process.exit(1);
  }

  assertDraftReadyForProduction(draft, 'newsletter delivery');

  if (!scheduledAt) {
    throw new Error(
      'Production delivery requires --schedule-at. Immediate subscriber sends are disabled.'
    );
  }

  const expectedScheduledAt = getNewsletterDeliveryAt(weekId).toISOString();
  if (scheduledAt !== expectedScheduledAt) {
    throw new Error(
      `Refusing unexpected delivery time ${scheduledAt}; ${weekId} must be delivered at ${expectedScheduledAt} (09:00 Europe/Bucharest).`
    );
  }

  const apiKey = process.env.RESEND_API_KEY;
  const segmentId =
    process.env.RESEND_SEGMENT_ID || process.env.RESEND_AUDIENCE_ID;

  if (!apiKey) {
    console.error('Error: RESEND_API_KEY environment variable is required');
    process.exit(1);
  }

  if (!segmentId) {
    console.error('Error: RESEND_SEGMENT_ID environment variable is required');
    process.exit(1);
  }

  const desired = createDesiredNewsletterDelivery({
    weekId,
    segmentId,
    scheduledAt,
    subject,
    html,
    deliverySha256,
  });
  const gateway = new ResendNewsletterBroadcastGateway(apiKey);
  const existingManifest = loadNewsletterDeliveryManifest(ROOT_DIR, weekId);

  try {
    const manifest = await reconcileNewsletterDelivery({
      desired,
      gateway,
      manifest: existingManifest,
      allowMutations: canMutateNewsletterDelivery(weekId),
    });
    const manifestPath = saveNewsletterDeliveryManifest(ROOT_DIR, manifest);
    console.log(`✓ Broadcast ${manifest.broadcastId} is ${manifest.remoteStatus}`);
    console.log(`✓ Delivery fixed at ${manifest.scheduledAt}`);
    console.log(`✓ Delivery manifest saved to ${manifestPath}`);
  } catch (error) {
    await sendAlert({
      title: 'Newsletter scheduling failed',
      weekId,
      reason: 'Could not safely reconcile the Resend broadcast',
      details: error instanceof Error ? error.message : String(error),
      actionItems: [
        'Check the Resend dashboard at <a href="https://resend.com/broadcasts">resend.com/broadcasts</a>',
        `Check the delivery manifest for ${weekId} in <code>data/deliveries/</code>`,
        'Confirm that the draft is editor-approved and still matches its delivery lock',
        `Rerun the Send Newsletter workflow manually for week ${weekId}; it will reconcile the same broadcast rather than create a duplicate`,
      ],
    });
    throw error;
  }
}

// A theme's images live on goodbrief.ro; a broken image must not reach subscribers.
async function assertThemeImageLive(url: string): Promise<void> {
  const response = await fetch(url);
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.startsWith('image/')) {
    throw new Error(
      `Theme image ${url} is not live (HTTP ${response.status}, ${type || 'no content type'}). Push it to main and wait for the Cloudflare Pages deploy before sending.`
    );
  }
}

// Main entry point
async function main(): Promise<void> {
  const args = parseArgs();

  console.log(`\n📬 Good Brief Newsletter - ${args.mode.toUpperCase()} mode`);
  console.log(`Week: ${args.week}\n`);

  // Load draft
  console.log('Loading draft...');
  const draft = loadDraft(args.week);
  console.log(`✓ Loaded ${draft.selected.length} articles`);
  if (args.mode !== 'send') {
    const validationNotes = formatValidationNotesForConsole(draft);
    if (validationNotes) {
      console.log(`${validationNotes}\n`);
    }
  }

  const email = buildNewsletterEmail(draft);
  const grouped = email.grouped;
  console.log(
    `✓ Grouped: ${grouped['local-heroes'].length} local-heroes, ${grouped.wins.length} wins, ${grouped['green-stuff'].length} green-stuff, ${grouped['quick-hits'].length} quick-hits`
  );
  console.log('Using wrapper copy from draft');

  // Render HTML
  console.log('Rendering email HTML...');
  const { html, subject, deliverySha256 } = email;
  console.log('✓ Email rendered\n');
  console.log(`Delivery SHA-256: ${deliverySha256}\n`);

  if (draft.theme && args.mode !== 'preview') {
    const images = draft.theme.scene ? getHolidayAssets(draft.theme.scene).map(asset => asset.url) : [draft.theme.header.url];
    for (const url of images) await assertThemeImageLive(url);
    console.log(`✓ Theme "${draft.theme.name}" images are live`);
  }

  // Handle mode
  switch (args.mode) {
    case 'preview':
      await handlePreview(html, args.week);
      break;
    case 'test': {
      assertDraftValidated(draft, 'test newsletter delivery');
      const result = await handleTest(html, subject);
      recordDraftTestDelivery(draft, result.sentAt, result.id);
      saveDraft(args.week, draft);
      console.log('✓ Recorded tested delivery hash in the draft');
      console.log('Remember to commit and push the updated draft before Monday.');
      break;
    }
    case 'send':
      await handleSend(
        html,
        subject,
        deliverySha256,
        args.week,
        args.confirm,
        args.automated,
        draft,
        args.scheduleAt
      );
      break;
  }

  console.log('\n✨ Done!');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
