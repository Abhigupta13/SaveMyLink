import { describe, expect, test } from 'vitest';
import { allowedAssignees, validateEmail, validateName, validatePassword } from '@/lib/validation';

/**
 * The same functions run in the signup form and in actions/auth.ts.
 * A rule that exists only on the client is not a rule.
 */

describe('account fields', () => {
  test('a name needs two real characters', () => {
    expect(validateName('')).toBe('Please enter your name');
    expect(validateName('   ')).toBe('Please enter your name');
    expect(validateName('A')).toBe('Name is too short');
    expect(validateName('  Bo ')).toBe('');
  });

  test('an email has to look like an address', () => {
    expect(validateEmail('')).toMatch(/email/i);
    expect(validateEmail('not-an-email')).toMatch(/valid email/i);
    expect(validateEmail('a@b.c')).toMatch(/valid email/i);
    expect(validateEmail('  Person@Example.com ')).toBe('');
  });

  test('a password must clear every rule, and the message names the ones it missed', () => {
    expect(validatePassword('')).toBe('Please enter a password');
    expect(validatePassword('short')).toMatch(/at least 8 characters/);
    expect(validatePassword('longenough')).toMatch(/uppercase/);
    expect(validatePassword('Longenough')).toMatch(/number/);
    expect(validatePassword('Longenough1')).toMatch(/special character/);
    expect(validatePassword('Longenough1!')).toBe('');
  });
});

describe('assignees a write may store', () => {
  const people = ['owner@example.com', 'member@example.com'];

  test('a stranger, a duplicate, and a non-address are dropped', () => {
    expect(allowedAssignees('Member@Example.com', ['owner@example.com', 'stranger@example.com', 'nope', 'owner@example.com'], people))
      .toEqual(['member@example.com', 'owner@example.com']);
  });

  test('an empty roster stores nobody', () => {
    expect(allowedAssignees('owner@example.com', ['member@example.com'], [])).toEqual([]);
  });
});
