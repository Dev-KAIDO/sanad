/**
 * Arabic text normalization utilities for search indexing and duplicate-candidate screening.
 *
 * IMPORTANT POLICY INVARIANT:
 * - Always preserve the original legal name verbatim for display and official documents.
 * - Normalized keys are used strictly for search and candidate screening — NEVER to
 *   automatically merge two individual records.
 */

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670]/g;
const TATWEEL_REGEX = /\u0640/g;
const MULTI_WHITESPACE_REGEX = /\s+/g;

const ARABIC_INDIC_DIGIT_OFFSET = 0x0660;
const EXTENDED_ARABIC_INDIC_DIGIT_OFFSET = 0x06f0;

/**
 * Converts Arabic-Indic (٠-٩) and Extended Arabic-Indic (۰-۹) digits to ASCII (0-9).
 */
export function normalizeDigits(input: string): string {
  return input.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (char) => {
    const code = char.charCodeAt(0);
    if (code >= ARABIC_INDIC_DIGIT_OFFSET && code <= ARABIC_INDIC_DIGIT_OFFSET + 9) {
      return String(code - ARABIC_INDIC_DIGIT_OFFSET);
    }
    return String(code - EXTENDED_ARABIC_INDIC_DIGIT_OFFSET);
  });
}

/**
 * Produces a canonical normalized Arabic search key without mutating the source text.
 */
export function normalizeArabicName(input: string): string {
  return normalizeDigits(input.normalize('NFKC'))
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(TATWEEL_REGEX, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627') // آ أ إ ٱ -> ا
    .replace(/\u0629/g, '\u0647') // ة -> ه
    .replace(/\u0649/g, '\u064A') // ى -> ي
    .replace(MULTI_WHITESPACE_REGEX, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Produces a secondary fuzzy-matching key for duplicate candidate scoring only.
 * Never used for automatic record merging.
 */
export function normalizeArabicFuzzyKey(input: string): string {
  return normalizeArabicName(input)
    .replace(/\u0624/g, '\u0648') // ؤ -> و
    .replace(/\u0626/g, '\u064A') // ئ -> ي
    .replace(/\u0621/g, '') // ء
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(MULTI_WHITESPACE_REGEX, ' ')
    .trim();
}
