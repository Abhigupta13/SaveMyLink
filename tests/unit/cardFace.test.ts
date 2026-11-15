import { describe, expect, test } from 'vitest';
import { bankLook, dobCaption, faceDigits, facePan, payKindLabel, payNetwork } from '@/lib/cardFace';

describe('card face', () => {
  test('credit and debit are the only payment kinds', () => {
    expect(payKindLabel('credit')).toBe('Credit');
    expect(payKindLabel('debit')).toBe('Debit');
    expect(payKindLabel('prepaid')).toBe('');
  });

  test('the network comes from the number', () => {
    expect(payNetwork('4111111111111111')).toBe('visa');
    expect(payNetwork('5425233430109903')).toBe('mastercard');
    expect(payNetwork('2221000000000009')).toBe('mastercard');
    expect(payNetwork('2720000000000005')).toBe('mastercard');
    expect(payNetwork('2721000000000004')).toBe('unknown');
    expect(payNetwork('378282246310005')).toBe('amex');
    expect(payNetwork('30569309025904')).toBe('diners');
    expect(payNetwork('6074841234567890')).toBe('rupay');
    expect(payNetwork('6521661234567890')).toBe('rupay');
    expect(payNetwork('')).toBe('unknown');
  });

  test('a known bank colours the card, including from the nickname', () => {
    expect(bankLook('HDFC Millennia', 'Salary').key).toBe('hdfc');
    expect(bankLook('HDFC Millennia', 'Salary').detail).toBe('HDFC Millennia');
    expect(bankLook('SBI', 'Debit').detail).toBe('');
    expect(bankLook('', 'SBI SimplySAVE').key).toBe('sbi');
    expect(bankLook('', 'SBI SimplySAVE').label).toBe('State Bank of India');
    expect(bankLook('Neighbourhood bank', 'Rent').key).toBe('plain');
    expect(bankLook('Neighbourhood bank', 'Rent').label).toBe('Neighbourhood bank');
  });

  test('short bank words do not fire inside other words', () => {
    expect(bankLook('', 'Yesterday groceries').key).toBe('plain');
    expect(bankLook('', 'August rent').key).toBe('plain');
    expect(bankLook('', 'estate bank errand').key).toBe('plain');
    expect(bankLook('AU', 'Salary').key).toBe('au');
    expect(bankLook('', '3782', 'amex').key).toBe('amex');
  });

  test('a hidden number keeps only the last group', () => {
    expect(faceDigits('4111111111111111', false, 'visa')).toBe('••••   ••••   ••••   1111');
    expect(faceDigits('4111111111111111', true, 'visa')).toBe('4111   1111   1111   1111');
    expect(faceDigits('378282246310005', false, 'amex')).toBe('••••   ••••••   10005');
    expect(faceDigits('123456789012', false, 'unknown', 3)).toBe('••••   ••••   9012');
    expect(faceDigits('', false, 'unknown', 3)).toBe('••••   ••••   ••••');
    expect(facePan('ABCDE1234F', false)).toBe('•••••• 234F');
    expect(facePan('ABCDE1234F', true)).toBe('ABCDE1234F');
  });

  test('a four-digit year is a year of birth', () => {
    expect(dobCaption('1994')).toBe('Year of birth');
    expect(dobCaption('01/01/1994')).toBe('DOB');
  });
});
