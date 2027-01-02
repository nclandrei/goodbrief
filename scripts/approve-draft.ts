#!/usr/bin/env npx tsx

/**
 * Manually approve a draft after editor review (e.g. reshuffling articles).
 * Sets validation.status = 'passed' with approvalSource = 'editor-review'
 * so the Monday send workflow accepts it.
 *
 * Usage: npm run approve-draft -- --week 2026-W13
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from './lib/assessment-files.js';
import { materializeIndependentDraft, type IndependentProof } from './send-independent-proof.js';
import { lockDraftForDelivery } from './lib/draft-delivery.js';
import { resolveProjectRoot } from './lib/project-root.js';
import { MIN_SENDABLE_ARTICLE_COUNT } from './lib/newsletter-policy.js';
import type { NewsletterDraft } from './types.js';

function parseArgs(): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--week' && args[i + 1]) {
      return args[i + 1];
    }
  }
  throw new Error('Missing required --week argument (e.g. --week 2026-W13)');
}

function main(): void {
  const rootDir = resolveProjectRoot(import.meta.url);
  const weekId = parseArgs();
  const draftPath = join(rootDir, 'data', 'drafts', `${weekId}.json`);

  if (!existsSync(draftPath)) {
    throw new Error(`Draft not found at ${draftPath}`);
  }

  const draft: NewsletterDraft = JSON.parse(readFileSync(draftPath, 'utf-8'));

  if (draft.selected.length < MIN_SENDABLE_ARTICLE_COUNT) {
    throw new Error(
      `Draft has only ${draft.selected.length} selected articles (minimum ${MIN_SENDABLE_ARTICLE_COUNT}). Add more articles before approving.`
    );
  }

  // Editorial revisions may change order or theme. Factual copy still needs a
  // matching review, even when someone edited the draft after the Saturday proof.
  const directory = join(rootDir, 'data', 'assessments', weekId);
  const manifest = join(directory, 'input-manifest.json');
  const proofPath = join(rootDir, 'data', 'orb-proofs', `${weekId}.json`);
  const proof = existsSync(proofPath) ? readJson<IndependentProof>(proofPath) : undefined;
  const frozenVersion = existsSync(manifest) ? readJson<{ version?: number }>(manifest).version : undefined;
  if ((proof?.assessment?.version ?? 1) >= 2 || (frozenVersion ?? 1) >= 2) {
    if (!proof || !proof.assessment?.review || (frozenVersion !== undefined && proof.assessment.version !== frozenVersion)) {
      throw new Error('Missing independently reviewed proof');
    }
    const reviewed = materializeIndependentDraft(proof, readJson(join(directory, 'input.json')));
    const stories = (edition: NewsletterDraft) => edition.selected.map(({ id, title, summary, url, category }) =>
      ({ id, title, summary, url, category })).sort((a, b) => a.id.localeCompare(b.id));
    if (reviewed.weekId !== weekId || !isDeepStrictEqual(stories(reviewed), stories(draft)) ||
        !isDeepStrictEqual(reviewed.wrapperCopy, draft.wrapperCopy)) {
      throw new Error('Draft differs from independent claim review; review the revised copy before approval');
    }
  }

  const now = new Date().toISOString();

  draft.validation = {
    ...draft.validation,
    generatedAt: draft.validation?.generatedAt || now,
    candidateCount: draft.validation?.candidateCount || draft.selected.length + (draft.reserves?.length || 0),
    flagged: draft.validation?.flagged || [],
    status: 'passed',
    approvalSource: 'editor-review',
    checkedAt: now,
  };

  const deliverySha256 = lockDraftForDelivery(draft, now);

  writeFileSync(draftPath, JSON.stringify(draft, null, 2) + '\n');

  console.log(`Draft ${weekId} approved (editor-review).`);
  console.log(`  Selected articles: ${draft.selected.length}`);
  console.log(`  Reserves: ${draft.reserves?.length || 0}`);
  console.log(`  Approved at: ${now}`);
  console.log(`  Delivery SHA-256: ${deliverySha256}`);
  console.log('\nRemember to commit and push this change.');
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
