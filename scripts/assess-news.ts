#!/usr/bin/env npx tsx
// No inference API: Amp reads input pages and authors assessment JSON batches.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditJudgments, fingerprint, gradingArticle, hash, isCandidate, rejectPacket, startAssessment, validateAssessment, type AssessmentRun, type ClaimReview, type EditorialChallenge, type SecondLook } from './lib/amp-assessment.js';
import { fillExcerpts, publisherBody } from './lib/publisher.js';
import { armAssessment, finishAssessment, inspectAssessment, readJson as load, saveAssessmentJson as save, wakeAssessment } from './lib/assessment-worker.js';
import { challengePacket, claimPacket, validateChallenge, validateClaims, type IndependentProof } from './send-independent-proof.js';
import type { NewsletterDraft, WeeklyBuffer } from './types.js';

const [command, directory, argument] = process.argv.slice(2);
try {
  if (!directory) throw new Error('Use assess-news.ts init|page|import|check|audit|rejects|source|claims|reader|novelty|consolidate|finish|arm|wake|status <run-directory> [arguments]');
  const inputPath = join(directory, 'input.json');
  const runPath = join(directory, 'assessment.json');
  if (command === 'init') {
    if (existsSync(runPath)) throw new Error('Refusing to overwrite a run; resume it instead');
    const raw = load(argument) as WeeklyBuffer;
    if (existsSync(inputPath) && hash(load(inputPath)) !== hash(raw)) throw new Error('Interrupted initialization has a different input snapshot');
    // Eligibility is judged at the review clock that weekly-review.ts uses, not wall time.
    const asOf = new Date(process.env.GOODBRIEF_REVIEW_NOW || Date.now());
    if (!Number.isFinite(asOf.getTime())) throw new Error('Invalid GOODBRIEF_REVIEW_NOW review clock');
    const run = startAssessment(raw, asOf.toISOString());
    const curatorThread = process.argv[5] ?? process.env.AMP_THREAD_ID;
    if (!curatorThread) throw new Error('Provide the curator thread ID after the raw file');
    save(inputPath, raw);
    const eligible = validateAssessment(run, raw).missingIndices;
    run.version = 3;
    run.review = { curatorThread, supplements: await fillExcerpts(raw.articles, eligible), captures: {} };
    validateAssessment(run, raw);
    save(join(directory, 'input-manifest.json'), { version: run.version, curatorThread, acquiredAt: run.startedAt, weekId: raw.weekId, inputHash: run.inputHash,
      rows: raw.articles.map((a, index) => ({ index, id: a?.id, fingerprint: fingerprint(raw, index) })) });
    save(runPath, run);
  } else if (command === 'arm') {
    armAssessment(fileURLToPath(new URL('../', import.meta.url)), directory, argument, Number(process.argv[5] ?? 90));
    console.log(`Worker armed locally. Install ${join(directory, 'schedule-request.json')} with Amp set_schedule and confirm it with get_schedule before unattended work.`);
  } else if (command === 'wake') {
    console.log(JSON.stringify(wakeAssessment(fileURLToPath(new URL('../', import.meta.url)), directory, argument), null, 2));
  } else if (command === 'status') {
    const { coverage, complete } = inspectAssessment(directory);
    console.log(JSON.stringify({ ...coverage, complete }, null, 2));
    if (!complete) process.exitCode = 1;
  } else {
    const { raw, run, coverage, proof } = inspectAssessment(directory);
    if (proof && ['import', 'rejects', 'source', 'claims', 'reader', 'novelty'].includes(command)) throw new Error('Cannot modify a finished assessment');
    if (command === 'page') {
      const offset = Number(argument ?? 0);
      if (!Number.isInteger(offset) || offset < 0) throw new Error('Offset must be a nonnegative integer');
      console.log(JSON.stringify(coverage.missingIndices.slice(offset, offset + 25).map(index => gradingArticle(run, raw, index)), null, 2));
    } else if (command === 'source') {
      if (!run.review || !argument || coverage.missing) throw new Error('Use source <run> <index> ... after grading');
      for (const value of process.argv.slice(4)) {
        const index = Number(value);
        if (!Number.isInteger(index) || !isCandidate(run, index)) throw new Error(`Not a candidate: ${value}`);
        const path = join(directory, 'sources', `${index}.json`);
        if (!run.review.captures[index]) {
          const article = raw.articles[index];
          const sourceText = await publisherBody(article);
          if (sourceText.length < 500 || sourceText === article.summary.trim()) throw new Error(`Insufficient publisher text: ${index}`);
          const receipt = { url: article.url, fetchedAt: new Date().toISOString(), sourceHash: hash(sourceText) };
          save(path, { index, ...receipt, sourceText });
          run.review.captures[index] = receipt;
          save(runPath, run);
        }
        console.log(path);
      }
    } else if (command === 'rejects' || command === 'claims' || command === 'reader' || command === 'novelty' || command === 'consolidate') {
      if (!run.review || coverage.missing) throw new Error('Complete grading before independent review');
      const proposal = command === 'rejects' ? undefined : { ...load<IndependentProof>(join(directory, 'proposal.json')), assessment: run };
      if (command === 'consolidate') {
        const facts = validateClaims(proposal!, raw);
        const reader = validateChallenge('reader', proposal!, raw);
        const novelty = validateChallenge('novelty', proposal!, raw);
        console.log(JSON.stringify({ reviewHash: hash(run.review), reconsider: run.review.secondLook!.rows.filter(r => r.verdict === 'reconsider'),
          wrapper: facts.wrapper, reader: reader.weakest, novelty: novelty.weakest,
          articles: facts.rows.map(({ index, verdict, notes }) => ({ index, facts: { verdict, notes },
            reader: reader.rows.find(row => row.index === index), novelty: novelty.rows.find(row => row.index === index) })),
        }, null, 2));
      } else if (!argument) {
        const path = join(directory, `${command}.json`);
        const packet = command === 'rejects' ? rejectPacket(run, raw) : command === 'claims' ? claimPacket(proposal!, raw)
          : challengePacket(command, proposal!, raw);
        if (command === 'reader') {
          const examples = ['2026-W46', '2026-W48'].map(weekId => {
            const draft = load<NewsletterDraft>(fileURLToPath(new URL(`../data/drafts/${weekId}.json`, import.meta.url)));
            return { weekId, titles: draft.selected.map(({ category, title }) => ({ category, title })) };
          });
          const selected = new Set(proposal!.selected.map(a => a.id));
          const latest = new Map(run.sourceChecks.map(c => [c.index, c.verdict]));
          const alternatives = [...latest].filter(([index, verdict]) => verdict === 'verified' && !selected.has(raw.articles[index].id))
            .slice(-8).map(([index]) => ({ index, title: raw.articles[index].title }));
          save(join(directory, 'comparison.json'), { examples, alternatives });
        }
        save(path, packet);
        console.log(path);
      } else {
        const response = load<SecondLook | ClaimReview | EditorialChallenge>(argument);
        if (!process.argv[5] || response.reviewerThread !== process.argv[5]) throw new Error('Reviewer must match the source thread ID');
        if (command === 'claims') {
          run.review.facts = response as ClaimReview;
          validateClaims(proposal!, raw);
        } else if (command === 'rejects') {
          if (run.review.secondLook) throw new Error('Second look already recorded');
          run.review.secondLook = response as SecondLook;
          validateAssessment(run, raw, true);
        } else {
          run.review[command] = response as EditorialChallenge;
          validateChallenge(command, proposal!, raw);
        }
        save(runPath, run);
      }
    } else if (command === 'import') {
      const batch = load<{ assessments?: AssessmentRun['assessments']; sourceChecks?: AssessmentRun['sourceChecks'] }>(argument);
      if (!Array.isArray(batch.assessments ?? []) || !Array.isArray(batch.sourceChecks ?? [])) throw new Error('Invalid batch');
      run.assessments.push(...(batch.assessments ?? []));
      run.sourceChecks.push(...(batch.sourceChecks ?? []));
      validateAssessment(run, raw);
      save(runPath, run);
    } else if (command === 'audit') {
      const report = { checkedAt: new Date().toISOString(), assessmentHash: hash(run), ...auditJudgments(run) };
      save(join(directory, 'judgment-audit.json'), report);
      console.log(JSON.stringify(report, null, 2));
    } else if (command === 'check') {
      const report = { checkedAt: new Date().toISOString(), inputHash: run.inputHash, assessmentHash: hash(run), ...coverage, complete: coverage.missing === 0 };
      save(join(directory, 'validation.json'), report);
      console.log(JSON.stringify(report, null, 2));
      if (coverage.missing) process.exitCode = 1;
    } else if (command === 'finish') {
      finishAssessment(directory, load<IndependentProof>(argument));
    } else throw new Error(`Unknown command: ${command}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
