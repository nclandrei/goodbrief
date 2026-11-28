import type { ProcessedArticle, RawArticle } from '../types.js';

type EditorialArticle =
  | Pick<ProcessedArticle, 'originalTitle' | 'summary'>
  | Pick<RawArticle, 'title' | 'summary'>;

const EDITORIAL_LABEL_PATTERN =
  String.raw`(?:galerie\s+foto|foto(?:\s*(?:&|/|\+)\s*video)?|video(?:\s*(?:&|/|\+)\s*foto|\s+interviu)?|interviu|grafic)`;

const EDITORIAL_LABEL_PREFIX_PATTERN = new RegExp(
  String.raw`^(?:(?:${EDITORIAL_LABEL_PATTERN})(?:\s*[|:.\-–—]\s*|\s+))+`,
  'iu'
);

const EDITORIAL_LABEL_SEPARATOR_SUFFIX_PATTERN = new RegExp(
  String.raw`\s*[|:.\-–—/]\s*${EDITORIAL_LABEL_PATTERN}(?:\s+[A-Z][\p{L}\d.-]+){0,2}\s*$`,
  'iu'
);

const EDITORIAL_LABEL_UPPERCASE_SUFFIX_PATTERN =
  /\s+(?:GALERIE\s+FOTO|FOTO(?:\s*&\s*VIDEO)?|VIDEO(?:\s*&\s*FOTO)?|GRAFIC|INTERVIU)\s*$/u;

const HTML_TAG_PATTERN = /<[^>]*>/gu;

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  apos: "'",
  nbsp: ' ',
  quot: '"',
};

const COMMERCIAL_FESTIVAL_PATTERNS = [
  /\bfestival(?:ului|ul)?\s+nostalgia\b/iu,
  /\bnostalgia\b[\s\S]{0,80}\b(?:festival|p[ăa]durea\s+b[ăa]neasa|muzica anilor|petrecere)\b/iu,
  /\buntold\b/iu,
  /\bneversea\b/iu,
  /\belectric\s+castle\b/iu,
  /\bbeach,\s*please\b/iu,
  /\bsaga\s+festival\b/iu,
  /\bmassif\b/iu,
];

const RESCUE_RESOLUTION_PATTERN =
  /(?:salvat|salvat[ăa]|salvați|salvate|recuperat|recuperat[ăa]|recuperați|intervenit|intervenție|spart geamul|transportat|transferat|poate\s+merge\s+din\s+nou|merge\s+din\s+nou|[șs]i-a\s+revenit|112)/iu;

const DANGER_PREMISE_PATTERN =
  /(?:bebelu[șs]|copil|copii|b[ăa]iat|b[ăa]tr[âa]n|minor|încuiat|incuiat|blocat|captiv|disp[ăa]rut|r[ăa]t[ăa]cit|munte|f[ăa]r[ăa]\s+provizii|extenuat|accident|fractur|c[ăa]zut|arsur|[îi]mpu[șs]c|p[âa]r[âa]u|scaun(?:ul)?\s+rulant|incendiu|înec|inec|spital|urgen[țt][ăa])/iu;

const DISASTER_PREMISE_PATTERN =
  /\b(?:exploz(?:ie|ii)|incendiu|inunda[țt]ie|cutremur|accident)\b/iu;

const DISASTER_AFTERMATH_SUPPORT_PATTERN =
  /\b(?:afectat[ăa]?|locatar(?:i|ii)?|famili(?:e|i|ile)|chiri(?:e|a|i|ile|ilor)|decont(?:are|area|eaz[ăa])|sprijin\s+financiar|ajutor|desp[ăa]gubir(?:e|i)|repara[țt]i(?:e|i|ile)|reconstruc[țt]ie)\b/iu;

const CRIME_RESOLUTION_PATTERN =
  /(?<!\p{L})(?:ho[țt]i|ho[țt]ul|furt|t[âa]lh[ăa]rie|jaf|flagrant|poli[țt]i[șs]ti|prins|prin[șs]i|arestat)/iu;

const SOFT_FIRST_PERSON_ESSAY_PATTERN =
  /\b(autocar|tren)\b[\s\S]*\b(m-am|lec[țt]ie pe care nu o voi uita|rom[âa]nia real[ăa])\b/iu;

const SPECULATIVE_COMMERCIAL_ACTION_PATTERN =
  /(?<!\p{L})(?:[îi]ncearc[ăa]|vrea|inten[țt]ioneaz[ăa])\s+s[ăa]\s+(?:dezvolt(?:e|a)|creeze|lanseze|construiasc[ăa])(?!\p{L})/iu;

const COMMERCIAL_PRODUCT_PATTERN =
  /\b(?:aplica[țt]i|produs|platform[ăa]|start-?up|compani|afacer|serviciu\s+digital)\w*/iu;

const SPONSORED_MARKER_PATTERNS = [
  /\((?:p|publicitate)\)/iu,
  /\[(?:p|publicitate)\]/iu,
  /\b(?:advertorial|sponsorizat[ăa]?|sponsored)\b/iu,
];

const REPUBLIC_OF_MOLDOVA_PATTERNS = [
  /\b(?:republica|republicii)\s+moldova\b/iu,
  /\br\.?\s*moldova\b/iu,
  /\bchi[șs]in[ăa]u\b/iu,
  /\bpod(?:ul)?\s+(?:nou\s+)?peste\s+prut\b/iu,
  /\bpeste\s+prut\b/iu,
];

const NATIONAL_SCHOOL_EXAM_PATTERN =
  /\b(?:bac(?:ul|ului)?|bacalaureat(?:ul|ului)?|evaluarea\s+na[țt]ional[ăa])\b/iu;

const ROUTINE_EXAM_RESULT_PATTERN =
  /\b(?:not(?:a|ă|e|ele|elor)|medi(?:a|e|ei|i|ile|ilor)|rezultat(?:ul|e|ele|elor)?|contesta[țt]i(?:e|a|i|ile|ilor)?|recorect\w*|promovabilitat(?:e|ea)|rata\s+de\s+promovare|punct(?:e|aj|ajul)?)\b/iu;

const SCHOOL_OLYMPIAD_PATTERN =
  /(?<![\p{L}\d])olimpiad(?:a|ă|ei|e|ele|elor)?(?![\p{L}\d])/iu;

const SCHOOL_ACADEMIC_CONTEXT_PATTERN =
  /(?:elev|liceen|student|junior|școlar|scolar|matematic|fizic|chimi|informatic|inteligen[țt][ăa]\s+artificial|biolog|geograf|lingvistic|astronom|știin[țt]ific|stiintific|creativitate|robotic)/iu;

const EXCEPTIONAL_MOLDOVA_PATTERNS = [
  /\b(?:dreptur(?:i|ile)\s+(?:omului|lgbtq?|lgbti|minorit[ăa][țt]ilor)|lgbtq?|lgbti|pride|queer)\b/iu,
  /\b(?:parteneriat(?:e)?\s+civil(?:e)?|c[ăa]s[ăa]tori(?:e|i)\s+între\s+persoane\s+de\s+acela[șs]i\s+sex)\b/iu,
  /\b(?:anti-discriminare|discriminare|egalitate|cedo|curtea\s+european[ăa]\s+a\s+drepturilor\s+omului)\b/iu,
  /\b(?:victorie|premier[ăa]|istoric[ăa]|recunoa[șs]te|legalizeaz[ăa])\b[\s\S]{0,80}\b(?:dreptur(?:i|ile)|lgbtq?|lgbti|minorit[ăa][țt]i|egalitate)\b/iu,
];

function articleTitle(article: EditorialArticle): string {
  return 'originalTitle' in article ? article.originalTitle : article.title;
}

function articleText(article: EditorialArticle): string {
  return `${articleTitle(article)} ${article.summary}`;
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/giu, (match, entity: string) => {
    const normalized = entity.toLowerCase();
    if (normalized.startsWith('#x')) {
      const codePoint = Number.parseInt(normalized.slice(2), 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    if (normalized.startsWith('#')) {
      const codePoint = Number.parseInt(normalized.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    return HTML_ENTITY_MAP[normalized] ?? match;
  });
}

export function normalizeDisplayTitle(title: string): string {
  let normalized = decodeHtmlEntities(title)
    .replace(HTML_TAG_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  normalized = normalized
    .replace(EDITORIAL_LABEL_PREFIX_PATTERN, '')
    .replace(EDITORIAL_LABEL_SEPARATOR_SUFFIX_PATTERN, '')
    .replace(EDITORIAL_LABEL_UPPERCASE_SUFFIX_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized;
}

export function getEditorialBlockReason(article: EditorialArticle): string | null {
  const text = articleText(article);
  const title = articleTitle(article);

  if (SPONSORED_MARKER_PATTERNS.some((pattern) => pattern.test(text))) {
    return 'sponsored-or-advertorial';
  }

  if (NATIONAL_SCHOOL_EXAM_PATTERN.test(title) && ROUTINE_EXAM_RESULT_PATTERN.test(title)) {
    return 'routine-national-exam-result';
  }

  if (
    SCHOOL_OLYMPIAD_PATTERN.test(title) &&
    SCHOOL_ACADEMIC_CONTEXT_PATTERN.test(text)
  ) {
    return 'school-academic-olympiad';
  }

  if (
    REPUBLIC_OF_MOLDOVA_PATTERNS.some((pattern) => pattern.test(title)) &&
    !EXCEPTIONAL_MOLDOVA_PATTERNS.some((pattern) => pattern.test(text))
  ) {
    return 'routine-republic-of-moldova-story';
  }

  if (COMMERCIAL_FESTIVAL_PATTERNS.some((pattern) => pattern.test(text))) {
    return 'commercial-festival-or-nostalgia';
  }

  if (
    SPECULATIVE_COMMERCIAL_ACTION_PATTERN.test(text) &&
    COMMERCIAL_PRODUCT_PATTERN.test(text)
  ) {
    return 'speculative-commercial-product';
  }

  if (CRIME_RESOLUTION_PATTERN.test(text)) {
    return 'crime-resolution';
  }

  if (
    DISASTER_PREMISE_PATTERN.test(title) &&
    DISASTER_AFTERMATH_SUPPORT_PATTERN.test(text)
  ) {
    return 'negative-premise-with-happy-ending';
  }

  if (RESCUE_RESOLUTION_PATTERN.test(text) && DANGER_PREMISE_PATTERN.test(text)) {
    return 'negative-premise-with-happy-ending';
  }

  if (SOFT_FIRST_PERSON_ESSAY_PATTERN.test(text)) {
    return 'soft-first-person-travel-essay';
  }

  return null;
}

export function shouldBlockEditorially(article: EditorialArticle): boolean {
  return getEditorialBlockReason(article) !== null;
}

export function normalizeRawArticleTitle(article: RawArticle): RawArticle {
  const title = normalizeDisplayTitle(article.title);
  return title === article.title ? article : { ...article, title };
}
