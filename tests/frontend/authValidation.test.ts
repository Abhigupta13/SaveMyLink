import { describe, expect, test } from 'vitest';
import { PASSWORD_RULES, validateEmail, validateName, validatePassword } from '@/lib/validation';

/**
 * What the signup, sign-in, and reset forms show before the request leaves the browser.
 * actions/auth.ts imports the same functions; tests/backend/authValidation.test.ts holds the write side.
 */

describe('form validation', () => {
  test('empty fields tell the person what to type', () => {
    expect(validateName('')).toBe('Please enter your name');
    expect(validateEmail('')).toMatch(/email/i);
    expect(validatePassword('')).toBe('Please enter a password');
  });

  test('each password rule can fail on its own, and a good password is silent', () => {
    expect(PASSWORD_RULES.map(rule => rule.label)).toEqual([
      'At least 8 characters',
      'One uppercase letter',
      'One number',
      'One special character',
    ]);
    expect(validatePassword('password1!')).toMatch(/uppercase/);
    expect(validatePassword('Password!')).toMatch(/number/);
    expect(validatePassword('Password1')).toMatch(/special/);
    expect(validatePassword('Password1!')).toBe('');
  });

  test('a padded valid email and name are accepted', () => {
    expect(validateEmail('  a@bc.de  ')).toBe('');
    expect(validateName('  Ada ')).toBe('');
  });
});
