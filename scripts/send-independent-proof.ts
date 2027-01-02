#!/usr/bin/env npx tsx

import 'dotenv/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Resend } from 'resend';
import type { ArticleCategory, NewsletterDraft, ProcessedArticle, WeeklyBuffer, WrapperCopy } from './types.js';
import { resolveProjectRoot } from './lib/project-root.js';
import {
  buildResendEmailIdempotencyKey,
  sendResendEmailWithRetry,
} from './lib/resend-email.js';
import { buildNewsletterEmail } from './lib/newsletter-email.js';
import { getNewsletterSectionOrder, MAX_SENDABLE_ARTICLE_COUNT, MIN_SENDABLE_ARTICLE_COUNT } from './lib/newsletter-policy.js';
import { hash, validateAssessedSelection, validateReviewRows, type AssessmentRun } from './lib/amp-assessment.js';
import { readJson, saveAssessmentJson } from './lib/assessment-files.js';
import type { EditorEmailReceipt } from './lib/editor-review.js';
import { addThemeSwitcher, hashThemeOptions, loadThemeOptions, type ThemeOption } from './lib/theme-switcher.js';

export interface IndependentArticle {
  id: string;
  title: string;
  summary: string;
  category: ArticleCategory;
  positivity: number;
  impact: number;
  audienceRelevance: number;
}
export interface IndependentProof {
  weekId: string;
  generatedAt: string;
  assessment: AssessmentRun;
  selected: IndependentArticle[];
  wrapperCopy: WrapperCopy;
}

function sourcedArticles(proof: IndependentProof, raw: WeeklyBuffer): Array<ProcessedArticle & IndependentArticle> {
  const sourceById = new Map(raw.articles.map((article) => [article.id, article]));
  return proof.selected.map((article) => {
    const source = sourceById.get(article.id)!;
    return {
      ...article,
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      originalTitle: source.title,
      url: source.url,
      publishedAt: source.publishedAt,
      processedAt: proof.generatedAt,
    };
  });
}

// Older receipts bind the default section order, regardless of proposal order.
function openingSection(proof: IndependentProof) {
  return proof.assessment.version === 3 ? proof.selected[0].category : undefined;
}

export function materializeIndependentDraft(proof: IndependentProof, raw: WeeklyBuffer): NewsletterDraft {
  validateIndependentProof(proof, raw);
  return {
    weekId: proof.weekId,
    generatedAt: proof.generatedAt,
    selected: sourcedArticles(proof, raw),
    reserves: [],
    totalProcessed: raw.articles.length,
    discarded: raw.articles.length - proof.selected.length,
    wrapperCopy: proof.wrapperCopy,
    // Only an editor can mark this draft ready for Monday's subscriber delivery.
    validation: { generatedAt: proof.generatedAt, candidateCount: proof.selected.length, flagged: [], status: 'failed' },
    ...(proof.assessment.version === 3 && { firstSection: openingSection(proof) }),
  };
}

const ROOT_DIR = resolveProjectRoot(import.meta.url);

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
}

// The reviewer sees the exact reader copy and publisher evidence, never the curator's
// scores, source verdicts or rationale. Rebuild this packet at every proof gate.
export function claimPacket(proof: IndependentProof, raw: WeeklyBuffer) {
  if (proof.weekId !== raw.weekId || !/^\d{4}-W\d{2}$/.test(proof.weekId)) {
    throw new Error('Proof and raw news must have the same valid week ID');
  }
  if (!Array.isArray(proof.selected) || proof.selected.length < MIN_SENDABLE_ARTICLE_COUNT ||
      proof.selected.length > MAX_SENDABLE_ARTICLE_COUNT) {
    throw new Error(`Proof needs ${MIN_SENDABLE_ARTICLE_COUNT}–${MAX_SENDABLE_ARTICLE_COUNT} selected stories`);
  }
  if (!proof.wrapperCopy?.greeting || !proof.wrapperCopy.intro || !proof.wrapperCopy.signOff) {
    throw new Error('Proof is missing reader-facing wrapper copy');
  }

  const rawById = new Map(raw.articles.map((article) => [article.id, article]));
  const seen = new Set<string>();
  const seenUrls = new Set<string>();
  for (const article of proof.selected) {
    const source = rawById.get(article.id);
    if (!source || !/^https?:\/\//.test(source.url)) {
      throw new Error(`Story ${article.id} has no valid raw source and URL`);
    }
    if (seen.has(article.id) || seenUrls.has(source.url)) {
      throw new Error(`Duplicate story in proof: ${article.id}`);
    }
    seen.add(article.id);
    seenUrls.add(source.url);
    if (!['local-heroes', 'wins', 'green-stuff', 'quick-hits'].includes(article.category)) {
      throw new Error(`Invalid category for ${article.id}`);
    }
    if (!article.title || !article.summary) {
      throw new Error(`Missing title or summary for ${article.id}`);
    }
    for (const signal of ['positivity', 'impact', 'audienceRelevance'] as const) {
      if (!Number.isInteger(article[signal]) || article[signal] < 0 || article[signal] > 100) {
        throw new Error(`Invalid ${signal} score for ${article.id}`);
      }
    }
  }
  if (!proof.assessment) throw new Error('Proof requires a complete Amp assessment ledger');
  validateAssessedSelection(proof.assessment, raw, proof.selected.map(article => article.id));
  const latestEvidence = Math.max(Date.parse(proof.assessment.startedAt), ...proof.assessment.assessments.map(a => Date.parse(a.assessedAt)), ...proof.assessment.sourceChecks.map(c => Date.parse(c.checkedAt)));
  if (!proof.generatedAt?.endsWith('Z') || !Number.isFinite(Date.parse(proof.generatedAt)) || Date.parse(proof.generatedAt) < latestEvidence || Date.parse(proof.generatedAt) > Date.now()) {
    throw new Error('Proof timestamp must follow assessment and source checks');
  }
  const articles = proof.selected.map(article => {
    const index = raw.articles.findIndex(source => source.id === article.id);
    const assessment = proof.assessment.assessments.find(item => item.index === index)!;
    if ((['positivity', 'impact', 'audienceRelevance'] as const).some(key => article[key] !== assessment[key])) {
      throw new Error(`Proof scores differ from assessment: ${article.id}`);
    }
    const { url, sourceText } = proof.assessment.sourceChecks.filter(c => c.index === index).at(-1)!;
    return { index, title: article.title, summary: article.summary, url, sourceText };
  });
  const packet = { weekId: proof.weekId, wrapperCopy: proof.wrapperCopy, articles };
  return { ...packet, packetHash: hash(packet) };
}

// Neither editorial critic sees scores, the curator's rationale or the fact-checker's evidence.
export function challengePacket(role: 'reader' | 'novelty', proof: IndependentProof, raw: WeeklyBuffer) {
  if (proof.assessment.version !== 3) throw new Error('Editorial challenges require a v3 assessment');
  const { weekId, articles, wrapperCopy } = claimPacket(proof, raw);
  const order = getNewsletterSectionOrder(openingSection(proof));
  const copy = articles.map(({ index, title, summary }, i) => {
    const source = raw.articles[index];
    if (role === 'novelty') return { index, title, summary, originalTitle: source.title, publishedAt: source.publishedAt, url: source.url };
    const category = proof.selected[i].category;
    if (i && order.indexOf(category) < order.indexOf(proof.selected[i - 1].category)) {
      throw new Error(`Group the proposal in newsletter order before reader review: ${order.join(', ')}`);
    }
    return { index, title, summary, category };
  });
  const packet = { role, weekId, articles: copy, ...(role === 'reader' ? { wrapperCopy } : { asOf: proof.assessment.asOf }) };
  return { ...packet, packetHash: hash(packet) };
}

export function validateChallenge(role: 'reader' | 'novelty', proof: IndependentProof, raw: WeeklyBuffer) {
  const response = proof.assessment.review?.[role];
  if (!response) throw new Error(`Independent ${role} review required`);
  const packet = challengePacket(role, proof, raw);
  validateReviewRows(packet, response);
  const { weakest, rows } = response;
  if (!rows.some(row => row.index === weakest?.index) || typeof weakest.notes !== 'string' || weakest.notes.trim().length < 30 ||
      rows.some(row => row.notes.trim() === weakest.notes.trim()) || [...rows, weakest].some(row => !['keep', 'revise'].includes(row.verdict))) {
    throw new Error(`Invalid ${role} review or missing critique of the weakest story`);
  }
  return response;
}

// A valid objection belongs in the consolidation report. It cannot authorize a proof.
export function validateClaims(proof: IndependentProof, raw: WeeklyBuffer) {
  const packet = claimPacket(proof, raw);
  const review = proof.assessment.review;
  if (!review?.facts) throw new Error('Independent claim review required');
  validateReviewRows(packet, review.facts);
  const { rows, wrapper } = review.facts;
  const validVerdict = (v: string) => v === 'supported' || (proof.assessment.version === 3 && v === 'revise');
  if (!wrapper || !validVerdict(wrapper.verdict) || typeof wrapper.notes !== 'string' || wrapper.notes.trim().length < 30) {
    throw new Error('Independent review must support the wrapper copy');
  }
  for (const row of rows) {
    const article = packet.articles.find(a => a.index === row.index)!;
    if (!validVerdict(row.verdict) || !Array.isArray(row.quotes) || !row.quotes.length ||
        row.quotes.some(q => typeof q !== 'string' || q.trim().length < 20 || !article.sourceText.includes(q))) {
      throw new Error(`Unsupported claim or missing publisher quote: ${row.index}`);
    }
  }
  return review.facts;
}

export function validateIndependentProof(proof: IndependentProof, raw: WeeklyBuffer): void {
  if (proof.assessment?.version === 1) {
    claimPacket(proof, raw);
    return;
  }
  const facts = validateClaims(proof, raw);
  if (facts.wrapper.verdict !== 'supported' || facts.rows.some(row => row.verdict !== 'supported')) {
    throw new Error('Unresolved factual objection: revise the proposal before proceeding');
  }
  if (proof.assessment.version !== 3) return;
  for (const role of ['reader', 'novelty'] as const) {
    const { rows, weakest } = validateChallenge(role, proof, raw);
    const objection = [...rows, weakest].find(row => row.verdict === 'revise');
    if (objection) throw new Error(`Unresolved ${role} objection at ${objection.index}: ${objection.notes}`);
  }
}

export function renderIndependentProof(proof: IndependentProof, raw: WeeklyBuffer, firstSection?: ArticleCategory): string {
  validateIndependentProof(proof, raw);
  const sourced = sourcedArticles(proof, raw);
  const sectionLabels: Record<ArticleCategory, string> = {
    'local-heroes': '🌱 Local Heroes',
    wins: '🏆 Wins',
    'green-stuff': '💚 Green Stuff',
    'quick-hits': '✨ Quick Hits',
  };
  const copy = proof.wrapperCopy;
  const articleHtml = getNewsletterSectionOrder(firstSection ?? openingSection(proof)).map(category => {
    const label = sectionLabels[category];
    const articles = sourced.filter((article) => article.category === category);
    if (!articles.length) return '';
    return `<h2 style="font-size:16px;color:#3d5f46;border-bottom:1px solid #e5e7eb;padding-top:16px">${label}</h2>${articles.map((article) => `
      <article style="padding:8px 0 18px">
        <h3 style="font-size:18px;margin:0 0 8px">${escapeHtml(article.title)}</h3>
        <p style="line-height:1.6;margin:0 0 8px">${escapeHtml(article.summary)}</p>
        <a style="color:#3d5f46" href="${escapeHtml(article.url)}">→ Citește pe ${escapeHtml(article.sourceName)}</a>
        <p style="font-size:12px;color:#6b7280">Pozitivitate ${article.positivity}/100 · Impact ${article.impact}/100 · Relevanță pentru public ${article.audienceRelevance}/100</p>
      </article>`).join('')}`;
  }).join('');

  return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;background:#f5f1eb;color:#1f2937;font-family:Arial,sans-serif">
    <main style="max-width:600px;margin:24px auto;padding:32px 24px;background:white;border-radius:8px">
      <header style="text-align:center"><img src="https://goodbrief.ro/logo.png" alt="Good Brief" width="120"><p style="color:#6b7280">Vești bune din România</p></header>
      <p style="font-size:13px;color:#6b7280">PROOF INDEPENDENT · ${escapeHtml(proof.weekId)} · Pentru revizie editorială, nu pentru abonați</p>
      <p>${escapeHtml(copy.greeting)}</p><p style="line-height:1.6">${escapeHtml(copy.intro)}</p>
      <p style="color:#6b7280">${proof.selected.length} știri, sub 5 minute.</p>
      ${articleHtml}
      <hr style="border:0;border-top:1px solid #e5e7eb"><p style="white-space:pre-line">${escapeHtml(copy.signOff)}</p>
      <p style="font-size:12px;color:#6b7280">Verifică sursele și aprobă separat versiunea finală înainte de trimiterea către abonați.</p>
    </main>
  </body></html>`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const week = args[args.indexOf('--week') + 1];
  if (!/^\d{4}-W\d{2}$/.test(week || '')) {
    throw new Error('Use --week YYYY-WXX');
  }
  const runArgument = args.includes('--run') ? args[args.indexOf('--run') + 1] : undefined;
  if (args.includes('--run') && (!runArgument || runArgument.startsWith('--'))) throw new Error('Use --run <assessment-directory>');
  const directory = runArgument ? resolve(runArgument) : undefined;
  const proof = readJson<IndependentProof>(directory ? join(directory, 'finished-proof.json') : join(ROOT_DIR, 'data', 'orb-proofs', `${week}.json`));
  const raw = readJson<WeeklyBuffer>(directory ? join(directory, 'input.json') : join(ROOT_DIR, 'data', 'raw', `${week}.json`));
  if (proof.weekId !== week) throw new Error('Requested week does not match proof');
  validateIndependentProof(proof, raw);
  const testEmail = args.includes('--test-email');
  const newsletter = testEmail ? buildNewsletterEmail(materializeIndependentDraft(proof, raw)) : null;
  // The receipt binds the proof content; proposed themes ride along with their own hash.
  const proofHtml = newsletter?.html ?? renderIndependentProof(proof, raw);
  let themes: ThemeOption[] | undefined;
  if (directory && !testEmail) {
    try {
      themes = loadThemeOptions(directory);
    } catch (error) {
      // Themes never block the proof.
      console.log(`Theme buttons skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const dryRun = args.includes('--dry-run');
  const cid = (option: ThemeOption) => `gb-theme-${option.theme.id}`;
  const html = themes
    ? addThemeSwitcher(proofHtml, themes, proof.weekId, option => (dryRun ? pathToFileURL(option.file).href : `cid:${cid(option)}`))
    : proofHtml;
  if (themes) console.log(`Proof includes buttons for ${themes.length} themes: ${themes.map(option => option.theme.name).join(', ')}`);
  if (args.includes('--materialize-draft')) {
    const draftPath = join(ROOT_DIR, 'data', 'drafts', `${week}.json`);
    if (existsSync(draftPath)) throw new Error(`Refusing to overwrite existing draft at ${draftPath}`);
    mkdirSync(dirname(draftPath), { recursive: true });
    writeFileSync(draftPath, `${JSON.stringify(materializeIndependentDraft(proof, raw), null, 2)}\n`, { flag: 'wx' });
    console.log(`Unapproved draft written to ${draftPath}`);
  }
  if (args.includes('--dry-run')) {
    const output = args[args.indexOf('--output') + 1];
    if (!output || output.startsWith('--')) throw new Error('Use --dry-run --output <path>');
    writeFileSync(output, html);
    console.log(`Preview written to ${output}`);
    return;
  }

  const usingAmpAccount = testEmail ? Boolean(process.env.AMP_USER_EMAIL) : !process.env.TEST_EMAIL;
  const recipient = usingAmpAccount ? process.env.AMP_USER_EMAIL : process.env.TEST_EMAIL;
  const apiKey = process.env.RESEND_API_KEY;
  if (!recipient || !apiKey) {
    throw new Error('TEST_EMAIL (or the Amp account email) and RESEND_API_KEY are required for editor-only email delivery');
  }
  const recipients = recipient.split(',').map((email) => email.trim()).filter(Boolean);
  if ((testEmail || directory) && recipients.length !== 1) {
    throw new Error('The independent newsletter review must have exactly one editor recipient');
  }
  const resend = new Resend(apiKey);
  const payload = {
    from: 'Good Brief <buna@goodbrief.ro>',
    to: recipients,
    subject: testEmail
      ? `[TEST] Good Brief ${week} – Vești bune din România`
      : `[PROOF INDEPENDENT] Good Brief ${week} – Vești bune din România`,
    html,
    ...(themes ? {
      attachments: themes.map(option => ({ filename: basename(option.file), content: readFileSync(option.file), contentType: 'image/gif', contentId: cid(option) })),
    } : {}),
  };
  const receiptPath = directory ? join(directory, testEmail ? 'test-email.json' : 'proof-email.json') : undefined;
  const receipt: EditorEmailReceipt = {
    version: 1, kind: testEmail ? 'test' : 'proof', proofHash: hash(proof), htmlHash: hash(proofHtml),
    ...(themes ? { themesHash: hashThemeOptions(themes) } : {}),
    recipientHash: hash(recipients), recipientCount: recipients.length, status: 'sending', attemptedAt: new Date().toISOString(),
  };
  if (receiptPath && existsSync(receiptPath)) {
    const previous = readJson<EditorEmailReceipt>(receiptPath);
    if (previous.version !== 1 || previous.kind !== receipt.kind || previous.proofHash !== receipt.proofHash ||
        previous.htmlHash !== receipt.htmlHash || previous.recipientHash !== receipt.recipientHash || previous.recipientCount !== 1) {
      throw new Error('Existing editor email receipt belongs to different content or recipient; refusing to resend');
    }
    if (previous.status !== 'accepted' || !previous.emailId) {
      throw new Error('Previous editor send has an uncertain outcome; inspect Resend before retrying, do not send blindly');
    }
    console.log(`Editor email was already accepted (${previous.emailId}); not sending again`);
    return;
  }
  if (receiptPath) saveAssessmentJson(receiptPath, receipt);
  console.log(`Sending ${testEmail ? 'test newsletter' : 'editor proof'} to ${usingAmpAccount ? 'the Amp account email' : 'TEST_EMAIL'}`);
  const result = await sendResendEmailWithRetry(resend.emails.send.bind(resend.emails), payload, {
    idempotencyKey: buildResendEmailIdempotencyKey(`${testEmail ? 'independent-test' : 'independent-proof'}-${week}`, payload),
  });
  if (receiptPath) saveAssessmentJson(receiptPath, { ...receipt, status: 'accepted', acceptedAt: new Date().toISOString(), emailId: result.id });
  console.log(`${testEmail ? 'Test newsletter' : 'Independent proof'} accepted by Resend (${result.id})`);
}

if (process.argv[1]?.endsWith('send-independent-proof.ts')) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
