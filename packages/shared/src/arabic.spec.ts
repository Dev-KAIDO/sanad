import { describe, expect, it } from 'vitest';
import { normalizeArabicFuzzyKey, normalizeArabicName, normalizeDigits } from './arabic.js';

describe('Arabic normalization utilities', () => {
  it('unifies alef variants, teh marbuta, alef maqsura, diacritics, and tatweel', () => {
    const raw = '  أَحْمَدُ   مُصْطَفَى   فَاطِمَةُ  الإبراهيمـــي  ';
    expect(normalizeArabicName(raw)).toBe('احمد مصطفي فاطمه الابراهيمي');
  });

  it('converts Arabic-Indic and Extended Arabic-Indic digits to ASCII', () => {
    expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(normalizeDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(normalizeArabicName('رقم ١٢٣')).toBe('رقم 123');
  });

  it('produces identical fuzzy keys for hamza-carrier variations without altering input', () => {
    const source = 'مؤمن فؤاد سائد';
    expect(normalizeArabicFuzzyKey(source)).toBe('مومن فواد سايد');
    expect(source).toBe('مؤمن فؤاد سائد');
  });
});
