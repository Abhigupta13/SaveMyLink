import { describe, test, expect } from 'vitest';
import {
  blankFields, displayValue, formatExpiryInput, listHint, maskedValue, normalizeCard,
} from '@/lib/cardFields';

describe('card fields', () => {
  test('a payment card keeps the number and drops a blank bank', () => {
    const res = normalizeCard('payment', ' HDFC ', [
      { key: 'kind', value: 'debit' },
      { key: 'holder', value: 'A. Shah' },
      { key: 'number', value: '4111 1111 1111 1111' },
      { key: 'expiry', value: '08/28' },
      { key: 'cvv', value: '123' },
      { key: 'bank', value: '  ' },
      { key: 'pin', value: '' },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nickname).toBe('HDFC');
    expect(res.fields.find(f => f.key === 'kind')?.value).toBe('debit');
    expect(res.fields.find(f => f.key === 'number')?.value).toBe('4111111111111111');
    expect(res.fields.find(f => f.key === 'number')?.secret).toBe(true);
    expect(res.fields.some(f => f.key === 'bank')).toBe(false);
    expect(res.fields.find(f => f.key === 'cvv')?.secret).toBe(true);
  });

  test('a payment card must be credit or debit', () => {
    const missing = normalizeCard('payment', 'HDFC', [
      { key: 'number', value: '4111111111111111' },
    ]);
    expect(missing.ok).toBe(false);
    const bad = normalizeCard('payment', 'HDFC', [
      { key: 'kind', value: 'prepaid' },
      { key: 'number', value: '4111111111111111' },
    ]);
    expect(bad.ok).toBe(false);
    expect(displayValue('payment', { key: 'kind', value: 'credit' })).toBe('Credit');
  });

  test('a bad PAN is refused and a spaced one is stored tight', () => {
    expect(normalizeCard('pan', 'Mine', [{ key: 'number', value: 'abcde1234f' }]).ok).toBe(true);
    const bad = normalizeCard('pan', 'Mine', [{ key: 'number', value: 'ABCDE12345' }]);
    expect(bad.ok).toBe(false);
    const good = normalizeCard('pan', 'Mine', [{ key: 'number', value: 'ABCDE 1234 F' }]);
    expect(good.ok && good.fields[0].value).toBe('ABCDE1234F');
  });

  test('aadhaar must be 12 digits and the list shows only the last 4', () => {
    const res = normalizeCard('aadhaar', 'Mine', [{ key: 'number', value: '1234 5678 9012' }]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(listHint('aadhaar', res.fields)).toBe('•••• 9012');
    expect(listHint('aadhaar', res.fields)).not.toContain('1234');
    expect(displayValue('aadhaar', res.fields[0])).toBe('1234 5678 9012');
  });

  test('voter id is stored as typed, uppercased', () => {
    const res = normalizeCard('voter', 'Mine', [{ key: 'epic', value: 'abc1234567' }]);
    expect(res.ok && res.fields[0].value).toBe('ABC1234567');
  });

  test('driving licence number is tightened and masked in the list', () => {
    const bad = normalizeCard('dl', 'Mine', [{ key: 'number', value: 'SHORT' }]);
    expect(bad.ok).toBe(false);
    const res = normalizeCard('dl', 'Mine', [{ key: 'number', value: 'ka-01 20190001234' }]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.fields.find(f => f.key === 'number')?.value).toBe('KA0120190001234');
    expect(listHint('dl', res.fields)).toBe('•••• 1234');
  });

  test('passport number must be 6 to 9 letters or digits', () => {
    expect(normalizeCard('passport', 'Mine', [{ key: 'number', value: 'a1234567' }]).ok).toBe(true);
    expect(normalizeCard('passport', 'Mine', [{ key: 'number', value: 'AB' }]).ok).toBe(false);
    const res = normalizeCard('passport', 'Travel', [
      { key: 'number', value: 'z 9876543' },
      { key: 'expiry', value: '14/03/2034' },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.fields.find(f => f.key === 'number')?.value).toBe('Z9876543');
    expect(listHint('passport', res.fields)).toBe('•••• 6543');
  });

  test('a custom card needs a label and a value, and caps the rows', () => {
    expect(normalizeCard('custom', 'Gate', [{ label: 'Code', value: '42', secret: true }]).ok).toBe(true);
    expect(normalizeCard('custom', 'Gate', [{ label: 'Code', value: '' }]).ok).toBe(false);
    const tooMany = Array.from({ length: 17 }, (_, i) => ({ label: `F${i}`, value: 'x' }));
    expect(normalizeCard('custom', 'Gate', tooMany).ok).toBe(false);
  });

  test('a secret short value stays fully masked', () => {
    expect(maskedValue('123')).toBe('•••');
    expect(maskedValue('4111111111111111')).toBe('•••• 1111');
  });

  test('expiry gains a slash as it is typed', () => {
    expect(formatExpiryInput('1', '')).toBe('1');
    expect(formatExpiryInput('12', '1')).toBe('12/');
    expect(formatExpiryInput('8', '')).toBe('08/');
    expect(formatExpiryInput('0828', '')).toBe('08/28');
    expect(formatExpiryInput('08', '08/')).toBe('0');
  });

  test('a new card starts with every template field empty', () => {
    expect(blankFields('pan').map(f => f.key)).toEqual(['name', 'number', 'dob']);
    expect(blankFields('aadhaar').map(f => f.key)).toEqual(['name', 'number', 'dob', 'gender', 'address']);
    expect(blankFields('dl').map(f => f.key)).toEqual([
      'name', 'relation', 'number', 'dob', 'bloodGroup', 'issueDate', 'validTill', 'address',
    ]);
    expect(blankFields('passport').map(f => f.key)).toEqual(['name', 'number', 'dob', 'expiry', 'placeOfIssue']);
    expect(blankFields('custom')).toHaveLength(1);
  });

  test('aadhaar gender is kept when it is filled and dropped when it is blank', () => {
    const filled = normalizeCard('aadhaar', 'Mine', [
      { key: 'number', value: '123456789012' },
      { key: 'gender', value: ' Female ' },
    ]);
    expect(filled.ok && filled.fields.find(f => f.key === 'gender')?.value).toBe('Female');
    const blank = normalizeCard('aadhaar', 'Mine', [
      { key: 'number', value: '123456789012' },
      { key: 'gender', value: '   ' },
    ]);
    expect(blank.ok && blank.fields.some(f => f.key === 'gender')).toBe(false);
  });
});
