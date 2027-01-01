import { normalizeArabicFuzzyKey, normalizeDigits } from './arabic.js';
import type { DuplicateConfidenceLevel, MatchReason } from './schemas/phase2.js';

export interface DuplicateCandidateSubject {
  id: string;
  fullNameNormalized: string;
  fullNameFuzzyKey: string;
  dateOfBirth: string | null;
  nationalIdType: string | null;
  nationalIdNormalized: string | null;
  phoneNormalized: string | null;
  alternatePhoneNormalized: string | null;
  governorate: string | null;
  familyIds: readonly string[];
}

export interface DuplicateEvaluationResult {
  score: number;
  level: DuplicateConfidenceLevel;
  reasons: MatchReason[];
  shouldFlag: boolean;
}

/**
 * Normalizes a national/identity document number for exact duplicate comparison:
 * converts Arabic-Indic digits to ASCII, uppercases Latin letters, and removes separators.
 */
export function normalizeIdentifier(input: string | null | undefined): string | null {
  if (!input) return null;
  const cleaned = normalizeDigits(input.normalize('NFKC'))
    .toUpperCase()
    .replace(/[\s\-_./]+/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Normalizes a phone number to ASCII digits (strips spaces, dashes, parens, leading +/00).
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = normalizeDigits(input).replace(/\D+/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  return digits.length >= 6 ? digits : null;
}

/**
 * Computes character-bigram Dice similarity (0..1) suitable for deterministic Arabic comparison.
 */
export function computeNameSimilarity(left: string, right: string): number {
  const a = normalizeArabicFuzzyKey(left).replace(/\s+/g, ' ');
  const b = normalizeArabicFuzzyKey(right).replace(/\s+/g, ' ');
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const gram = a.slice(i, i + 2);
    bigramsA.set(gram, (bigramsA.get(gram) ?? 0) + 1);
  }

  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const gram = b.slice(i, i + 2);
    const count = bigramsA.get(gram) ?? 0;
    if (count > 0) {
      overlap++;
      bigramsA.set(gram, count - 1);
    }
  }

  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

export function classifyDuplicateConfidence(score: number): DuplicateConfidenceLevel {
  if (score >= 75) return 'HIGH';
  if (score >= 50) return 'MEDIUM';
  return 'LOW';
}

/**
 * Deterministic, explainable duplicate candidate evaluator.
 * Strictly advisory — SANAD never auto-merges, auto-deletes, or auto-rejects based on this score.
 */
export function evaluateDuplicatePair(
  a: DuplicateCandidateSubject,
  b: DuplicateCandidateSubject,
): DuplicateEvaluationResult {
  const reasons: MatchReason[] = [];
  let score = 0;
  let strongIdentifierMatch = false;

  if (
    a.nationalIdNormalized &&
    b.nationalIdNormalized &&
    a.nationalIdNormalized === b.nationalIdNormalized
  ) {
    strongIdentifierMatch = true;
    score += 65;
    reasons.push({
      code: 'exact_national_id',
      labelAr: 'تطابق رقم الوثيقة الموحّد',
      weight: 65,
      detail:
        a.nationalIdType === b.nationalIdType
          ? 'نفس رقم الوثيقة ونفس النوع'
          : 'نفس رقم الوثيقة مع اختلاف نوع الوثيقة',
    });
  }

  const phonesA = new Set([a.phoneNormalized, a.alternatePhoneNormalized].filter(Boolean));
  const phonesB = [b.phoneNormalized, b.alternatePhoneNormalized].filter((p): p is string =>
    Boolean(p),
  );
  if (phonesB.some((p) => phonesA.has(p))) {
    strongIdentifierMatch = true;
    score += 25;
    reasons.push({
      code: 'exact_phone',
      labelAr: 'تطابق رقم الهاتف',
      weight: 25,
      detail: 'يشترك السجلان في رقم هاتف مطبّع واحد على الأقل',
    });
  }

  const simNorm = computeNameSimilarity(a.fullNameNormalized, b.fullNameNormalized);
  const simFuzzy = computeNameSimilarity(a.fullNameFuzzyKey, b.fullNameFuzzyKey);
  const bestSim = Math.max(simNorm, simFuzzy);

  if (bestSim >= 0.85) {
    score += 40;
    reasons.push({
      code: 'high_arabic_name_similarity',
      labelAr: 'تشابه مرتفع في الاسم العربي المطبّع',
      weight: 40,
      detail: `نسبة تشابه الاسم: ${Math.round(bestSim * 100)}%`,
    });
  } else if (bestSim >= 0.65) {
    score += 22;
    reasons.push({
      code: 'similar_arabic_name',
      labelAr: 'تشابه ملحوظ في الاسم العربي',
      weight: 22,
      detail: `نسبة تشابه الاسم: ${Math.round(bestSim * 100)}%`,
    });
  } else if (bestSim >= 0.45 && strongIdentifierMatch) {
    score += 10;
    reasons.push({
      code: 'partial_arabic_name_match',
      labelAr: 'تشابه جزئي في الاسم مع تطابق معرّف',
      weight: 10,
      detail: `نسبة تشابه الاسم: ${Math.round(bestSim * 100)}%`,
    });
  }

  if (a.dateOfBirth && b.dateOfBirth && a.dateOfBirth === b.dateOfBirth) {
    score += 18;
    reasons.push({
      code: 'same_date_of_birth',
      labelAr: 'تطابق تاريخ الميلاد',
      weight: 18,
      detail: a.dateOfBirth,
    });
  }

  if (
    a.governorate &&
    b.governorate &&
    a.governorate.trim().toLowerCase() === b.governorate.trim().toLowerCase()
  ) {
    score += 7;
    reasons.push({
      code: 'same_governorate',
      labelAr: 'تطابق المحافظة',
      weight: 7,
      detail: a.governorate,
    });
  }

  if (a.familyIds.length > 0 && b.familyIds.some((id) => a.familyIds.includes(id))) {
    score += 12;
    reasons.push({
      code: 'shared_family_link',
      labelAr: 'ارتباط سابق أو حالي بنفس الأسرة',
      weight: 12,
      detail: 'السجلان مرتبطان بنفس سجل الأسرة',
    });
  }

  const capped = Math.min(100, score);
  // Flag only when strong identifier matches OR combined multi-signal score >= 35 (avoid pure low-signal noise).
  const shouldFlag =
    strongIdentifierMatch || (capped >= 35 && reasons.length >= 2) || bestSim >= 0.85;

  return {
    score: capped,
    level: classifyDuplicateConfidence(capped),
    reasons,
    shouldFlag,
  };
}
