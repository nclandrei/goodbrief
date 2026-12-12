export interface RssSource {
  id: string;
  name: string;
  url: string;
}

export interface RawArticle {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  url: string;
  summary: string;
  publishedAt: string;
  fetchedAt: string;
}

export type ArticleCategory = "local-heroes" | "wins" | "green-stuff" | "quick-hits";

export interface WrapperCopy {
  greeting: string;
  intro: string;
  signOff: string;
  shortSummary: string;
}

export type CounterSignalVerdict = 'none' | 'borderline' | 'strong';

export interface CounterSignalFlag {
  candidateId: string;
  verdict: Exclude<CounterSignalVerdict, 'none'>;
  penaltyApplied: number;
  reason: string;
  relatedArticleIds: string[];
  relatedArticleTitles: string[];
  generatedAt: string;
}

export type DraftValidationStatus = 'passed' | 'failed';
export type DraftValidationVerdict =
  | 'fresh'
  | 'duplicate'
  | 'follow_up'
  | 'expired_action';
export type DraftValidationApprovalSource =
  | 'legacy-backfill'
  | 'validation-pipeline'
  | 'editor-review';

export interface DraftValidationBlockedArticle {
  articleId: string;
  reason: string;
  matchedOrigin?: string;
  matchedTitle?: string;
}

export interface DraftValidationReplacement {
  removedArticleId: string;
  replacementArticleId: string;
}

export interface DraftValidationAgentReviewedArticle {
  articleId: string;
  verdict: DraftValidationVerdict;
  notes: string;
  matchedOrigin?: string;
  matchedTitle?: string;
}

export interface DraftValidation {
  generatedAt: string;
  candidateCount: number;
  flagged: CounterSignalFlag[];
  status?: DraftValidationStatus;
  approvalSource?: DraftValidationApprovalSource;
  checkedAt?: string;
  freshnessWindowDays?: number;
  publishedHistoryCount?: number;
  recentDraftCount?: number;
  blockedArticles?: DraftValidationBlockedArticle[];
  replacements?: DraftValidationReplacement[];
  agentReviewed?: DraftValidationAgentReviewedArticle[];
}

export interface DraftDeliveryLock {
  version: 1;
  approvedSha256: string;
  approvedAt: string;
  testedSha256?: string;
  testedAt?: string;
  testMessageId?: string;
}

export interface ProcessedArticle {
  id: string;
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  title?: string;
  url: string;
  summary: string;
  positivity: number;
  impact: number;
  editorialInterest?: number;
  feltImpact?: number;
  certainty?: number;
  humanCloseness?: number;
  bureaucraticDistance?: number;
  promoRisk?: number;
  category: ArticleCategory;
  clusterId?: string;
  publishedAt: string;
  processedAt: string;
}

export interface WeeklyBuffer {
  weekId: string;
  articles: RawArticle[];
  lastUpdated: string;
}

/** An edition's look, chosen by the editor; written by scripts/apply-theme.ts. */
export interface NewsletterTheme {
  id: string;
  name: string;
  /** Animated header hosted on goodbrief.ro, shown at width × height. */
  header: { url: string; alt: string; width: number; height: number; placeholderColor: string };
  palette: { page: string; accent: string; band: string; bandText: string };
  /** Ornament row under the header; holiday scenes have none. */
  garland?: string;
  /** Footer line; holiday scenes have none, so the edition's sign-off is the only wish. */
  closing?: string;
  /**
   * A holiday look from scripts/lib/holiday-themes.ts. Its header GIF becomes the
   * fallback for a CSS-animated scene, and snow drifts over the whole email.
   */
  scene?: string;
}

export interface NewsletterDraft {
  weekId: string;
  generatedAt: string;
  selected: ProcessedArticle[];
  reserves: ProcessedArticle[];
  discarded: number;
  totalProcessed: number;
  wrapperCopy?: WrapperCopy;
  firstSection?: ArticleCategory;
  theme?: NewsletterTheme;
  validation?: DraftValidation;
  deliveryLock?: DraftDeliveryLock;
}
