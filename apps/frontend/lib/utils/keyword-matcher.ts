/**
 * Keyword extraction and matching utilities for JD-Resume comparison.
 */

// Common English stop words to filter out
const STOP_WORDS = new Set([
  // Articles
  'a',
  'an',
  'the',
  // Pronouns
  'i',
  'me',
  'my',
  'myself',
  'we',
  'our',
  'ours',
  'ourselves',
  'you',
  'your',
  'yours',
  'yourself',
  'yourselves',
  'he',
  'him',
  'his',
  'himself',
  'she',
  'her',
  'hers',
  'herself',
  'it',
  'its',
  'itself',
  'they',
  'them',
  'their',
  'theirs',
  'themselves',
  'what',
  'which',
  'who',
  'whom',
  'this',
  'that',
  'these',
  'those',
  // Verbs (common)
  'am',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'have',
  'has',
  'had',
  'having',
  'do',
  'does',
  'did',
  'doing',
  'will',
  'would',
  'could',
  'should',
  'might',
  'must',
  'shall',
  'can',
  'need',
  'dare',
  'ought',
  'used',
  // Prepositions
  'a',
  'an',
  'the',
  'and',
  'but',
  'if',
  'or',
  'because',
  'as',
  'until',
  'while',
  'of',
  'at',
  'by',
  'for',
  'with',
  'about',
  'against',
  'between',
  'into',
  'through',
  'during',
  'before',
  'after',
  'above',
  'below',
  'to',
  'from',
  'up',
  'down',
  'in',
  'out',
  'on',
  'off',
  'over',
  'under',
  'again',
  'further',
  'then',
  'once',
  // Conjunctions
  'and',
  'but',
  'or',
  'nor',
  'so',
  'yet',
  'both',
  'either',
  'neither',
  'not',
  'only',
  // Common words
  'here',
  'there',
  'when',
  'where',
  'why',
  'how',
  'all',
  'each',
  'every',
  'both',
  'few',
  'more',
  'most',
  'other',
  'some',
  'such',
  'no',
  'nor',
  'not',
  'only',
  'own',
  'same',
  'so',
  'than',
  'too',
  'very',
  'just',
  'also',
  'now',
  'etc',
  'within',
  // Job posting common words (not meaningful keywords)
  'role',
  'position',
  'job',
  'work',
  'working',
  'team',
  'company',
  'looking',
  'seeking',
  'required',
  'requirements',
  'responsibilities',
  'qualifications',
  'preferred',
  'experience',
  'years',
  'year',
  'ability',
  'skills',
  'knowledge',
  'strong',
  'excellent',
  'good',
  'great',
  'well',
  'include',
  'including',
  'includes',
  'must',
  'may',
  'like',
  'etc',
  'e.g',
  'i.e',
  'such',
  'via',
  // French function words and job-posting filler (stored without accents)
  ...(
    'avec dans pour les des une qui que sur par est sont mais nous vous ils elles aux ces ses son ' +
    'leur leurs cette cet plus tout tous toute toutes comme ainsi afin chez entre sans sous vers ' +
    'aussi dont tres etre avoir faire fait faits peut peuvent votre vos notre nos mon ton lui elle ' +
    'lors selon alors donc car bien avez avons ete etes pas aux dun dune lun lune nos mes tes ' +
    'poste postes mission missions profil entreprise equipe equipes recherchons recherche rejoindre ' +
    'experience experiences competences competence connaissance connaissances capacite maitrise ' +
    'stage stagiaire sein ainsi ceci cela celui celle'
  ).split(' '),
]);

// Minimum word length to consider as keyword
const MIN_WORD_LENGTH = 3;

/**
 * Extract significant keywords from text.
 * Filters out stop words, short words, and normalizes to lowercase.
 */
/** Lowercase and strip accents so "accompagné" stays one word ("accompagne"). */
function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function extractKeywords(text: string): Set<string> {
  const keywords = new Set<string>();

  // Split by non-word characters (keeps alphanumeric and hyphens)
  const words = normalizeText(text).split(/[^a-z0-9-]+/);

  for (const word of words) {
    // Skip short words, stop words, and pure numbers
    if (word.length >= MIN_WORD_LENGTH && !STOP_WORDS.has(word) && !/^\d+$/.test(word)) {
      keywords.add(word);
    }
  }

  return keywords;
}

/**
 * Split text into segments, marking which segments are keyword matches.
 * Returns an array of { text, isMatch } objects for rendering.
 */
export function segmentTextByKeywords(
  text: string,
  keywords: Set<string>
): Array<{ text: string; isMatch: boolean }> {
  const segments: Array<{ text: string; isMatch: boolean }> = [];

  // Split into word and non-word segments while preserving the original text
  // Use the same character set as extractKeywords: letters, digits, and hyphens
  const parts = text.split(/([^\p{L}\p{N}-]+)/u);

  for (const part of parts) {
    if (!part) continue;

    // Check if this part is a word (not just whitespace/punctuation)
    const isWord = /^[\p{L}\p{N}-]+$/u.test(part);

    if (isWord) {
      const cleanWord = normalizeText(part).replace(/^-+|-+$/g, '');
      const isMatch = keywords.has(cleanWord);
      segments.push({ text: part, isMatch });
    } else {
      // Whitespace or punctuation - not a match
      segments.push({ text: part, isMatch: false });
    }
  }

  return segments;
}

/**
 * The keyword set to score against. Prefers the curated list the backend
 * extracted from the JD (what the backend ATS score uses); falls back to the
 * every-word heuristic when it isn't available (older jobs).
 */
export function getJobKeywordSet(
  jobDescription?: string | null,
  jobKeywords?: readonly string[] | null
): Set<string> {
  const curated = (jobKeywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (curated.length > 0) return new Set(curated);
  return jobDescription && jobDescription.trim() ? extractKeywords(jobDescription) : new Set();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-word/phrase match (mirrors the backend `_keyword_in_text`). */
function phraseInText(keyword: string, textLower: string): boolean {
  return new RegExp(`(?<![a-z0-9_])${escapeRegExp(keyword)}(?![a-z0-9_])`).test(textLower);
}

/**
 * Calculate match statistics between resume text and JD keywords.
 * Single plain words use the token set; phrases and keywords with punctuation
 * (e.g. "machine learning", "node.js", "ci/cd") use a whole-word text match.
 */
export function calculateMatchStats(
  resumeText: string,
  jdKeywords: Set<string>
): {
  matchedKeywords: Set<string>;
  matchCount: number;
  totalKeywords: number;
  matchPercentage: number;
} {
  const resumeKeywords = extractKeywords(resumeText);
  const resumeLower = normalizeText(resumeText);
  const matchedKeywords = new Set<string>();

  for (const keyword of jdKeywords) {
    const normalized = normalizeText(keyword);
    const isPlainWord = /^[a-z0-9-]+$/.test(normalized);
    if (isPlainWord ? resumeKeywords.has(normalized) : phraseInText(normalized, resumeLower)) {
      matchedKeywords.add(keyword);
    }
  }

  const matchCount = matchedKeywords.size;
  const totalKeywords = jdKeywords.size;
  const matchPercentage = totalKeywords > 0 ? Math.round((matchCount / totalKeywords) * 100) : 0;

  return { matchedKeywords, matchCount, totalKeywords, matchPercentage };
}
