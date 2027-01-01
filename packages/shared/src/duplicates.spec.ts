import { describe, expect, it } from 'vitest';
import {
  computeNameSimilarity,
  evaluateDuplicatePair,
  normalizeIdentifier,
  normalizePhone,
} from './duplicates.js';
import { normalizeArabicFuzzyKey, normalizeArabicName } from './arabic.js';

function makeSubject(overrides: Partial<Parameters<typeof evaluateDuplicatePair>[0]> = {}) {
  const name = 'أحمد محمد العلي';
  return {
    id: '01936a48-0000-7000-8000-000000000001',
    fullNameNormalized: normalizeArabicName(name),
    fullNameFuzzyKey: normalizeArabicFuzzyKey(name),
    dateOfBirth: '1990-05-12',
    nationalIdType: 'NATIONAL_ID',
    nationalIdNormalized: null,
    phoneNormalized: null,
    alternatePhoneNormalized: null,
    governorate: 'صنعاء',
    familyIds: [],
    ...overrides,
  };
}

describe('Duplicate candidate normalization & explainable scoring', () => {
  it('normalizes Arabic-Indic identifiers and phone numbers', () => {
    expect(normalizeIdentifier('٠١-٢٣٤ / ab')).toBe('01234AB');
    expect(normalizePhone('+967 771-234-567')).toBe('967771234567');
    expect(normalizePhone('00967 771 234 567')).toBe('967771234567');
    expect(normalizePhone('12')).toBeNull();
  });

  it('scores exact national ID + similar Arabic name as HIGH with explainable reasons', () => {
    const a = makeSubject({ nationalIdNormalized: '100200300', phoneNormalized: '771112233' });
    const b = makeSubject({
      id: '01936a48-0000-7000-8000-000000000002',
      fullNameNormalized: normalizeArabicName('احمد محمد علي'),
      fullNameFuzzyKey: normalizeArabicFuzzyKey('احمد محمد علي'),
      nationalIdNormalized: '100200300',
    });

    const res = evaluateDuplicatePair(a, b);
    expect(res.shouldFlag).toBe(true);
    expect(res.level).toBe('HIGH');
    expect(res.reasons.map((r) => r.code)).toContain('exact_national_id');
  });

  it('flags uncertain matching Arabic name + DOB as review candidate without assuming certainty', () => {
    const a = makeSubject();
    const b = makeSubject({
      id: '01936a48-0000-7000-8000-000000000002',
      fullNameNormalized: normalizeArabicName('احمد محمد العلى'),
      fullNameFuzzyKey: normalizeArabicFuzzyKey('احمد محمد العلى'),
    });
    expect(computeNameSimilarity(a.fullNameNormalized, b.fullNameNormalized)).toBeGreaterThan(0.9);
    const res = evaluateDuplicatePair(a, b);
    expect(res.shouldFlag).toBe(true);
    expect(res.level).toBe('MEDIUM');
  });

  it('does not flag unrelated beneficiaries sharing only a governorate', () => {
    const a = makeSubject({ dateOfBirth: '1990-05-12' });
    const b = makeSubject({
      id: '01936a48-0000-7000-8000-000000000002',
      fullNameNormalized: normalizeArabicName('سالم حسن القحطاني'),
      fullNameFuzzyKey: normalizeArabicFuzzyKey('سالم حسن القحطاني'),
      dateOfBirth: '1975-11-01',
    });

    const res = evaluateDuplicatePair(a, b);
    expect(res.shouldFlag).toBe(false);
    expect(res.score).toBeLessThan(35);
  });
});
