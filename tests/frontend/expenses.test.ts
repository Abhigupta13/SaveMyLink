import { describe, expect, test } from 'vitest';
import { categoryOptionsForFlow, defaultCategoryForFlow, isKnownCategoryForFlow } from '@/lib/expenseCategories';
import { summarizeDrafts, type ExpenseDraft } from '@/lib/expenseDraft';
import { formatCompactINR, formatLedgerAmount, signedAmount } from '@/lib/expenseFlow';

function draft(over: Partial<ExpenseDraft>): ExpenseDraft {
  return {
    title: 'Row',
    amount: 0,
    currency: 'INR',
    date: '2026-01-01',
    category: 'other',
    classification: 'expense',
    flow: 'out',
    ...over,
  };
}

describe('ledger sign', () => {
  test('money out is negative and money in is positive, and the amount is always absolute', () => {
    expect(signedAmount(1500, 'out')).toBe(-1500);
    expect(signedAmount(-1500, 'out')).toBe(-1500);
    expect(signedAmount(1500, 'in')).toBe(1500);
    expect(signedAmount(Number.NaN, 'in')).toBe(0);
    expect(signedAmount(0)).toBe(-0);
  });

  test('the row label shows the direction', () => {
    expect(formatLedgerAmount(1500, 'out')).toBe('−₹1,500');
    expect(formatLedgerAmount(1500, 'in')).toBe('+₹1,500');
    expect(formatLedgerAmount(0, 'out')).toBe('₹0');
  });

  test('chips shorten rupees', () => {
    expect(formatCompactINR(0)).toBe('₹0');
    expect(formatCompactINR(850)).toBe('₹850');
    expect(formatCompactINR(1500)).toBe('₹1.5k');
    expect(formatCompactINR(10000)).toBe('₹10k');
    expect(formatCompactINR(250000)).toBe('₹2.5L');
    expect(formatCompactINR(1_000_000)).toBe('₹10L');
  });
});

describe('import summary and categories', () => {
  test('inflows, outflows, and cashback are totaled apart', () => {
    expect(summarizeDrafts([
      draft({ title: 'Groceries', amount: 400, flow: 'out', category: 'grocery' }),
      draft({ title: 'Salary', amount: 5000, flow: 'in', category: 'salary' }),
      draft({ title: 'Card cashback', amount: 40, flow: 'in', category: 'other' }),
    ])).toEqual({ totalOut: 400, totalIn: 5040, cashbackTotal: 40 });
  });

  test('a flow only offers its own categories', () => {
    expect(defaultCategoryForFlow('out')).toBe('food');
    expect(defaultCategoryForFlow('in')).toBe('salary');
    expect(isKnownCategoryForFlow('food', 'out')).toBe(true);
    expect(isKnownCategoryForFlow('salary', 'out')).toBe(false);
    expect(isKnownCategoryForFlow('cashback', 'in')).toBe(true);
    expect(categoryOptionsForFlow('in').every(option => option.value !== 'food')).toBe(true);
  });
});
