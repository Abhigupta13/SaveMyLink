import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import CardFace from '@/components/CardFace';

const hdfc = [
  { key: 'kind', value: 'debit' },
  { key: 'holder', value: 'A. Shah' },
  { key: 'number', value: '4111111111111111' },
  { key: 'expiry', value: '08/28' },
  { key: 'cvv', value: '123' },
  { key: 'bank', value: 'HDFC Millennia' },
];

const aadhaar = [
  { key: 'name', value: 'Abhishek Kumar' },
  { key: 'number', value: '123456789012' },
  { key: 'dob', value: '01/01/1994' },
  { key: 'gender', value: 'Male' },
  { key: 'address', value: '12, MG Road, Bengaluru' },
];

function face(props: ComponentProps<typeof CardFace>) {
  return renderToStaticMarkup(createElement(CardFace, props));
}

describe('card face markup', () => {
  test('a bank card hides the number and names the bank', () => {
    const html = face({ type: 'payment', nickname: 'Salary', fields: hdfc });
    expect(html).toContain('data-bank="hdfc"');
    expect(html).toContain('data-network="visa"');
    expect(html).toContain('HDFC Bank');
    expect(html).toContain('Debit');
    expect(html).toContain('1111');
    expect(html).not.toContain('4111');
    expect(html).toContain('CVV');
    expect(html).toContain('•••');
    expect(html).not.toContain('123');
  });

  test('opening the eye puts the full number and the CVV on the card', () => {
    const html = face({ type: 'payment', nickname: 'Salary', fields: hdfc, revealed: true });
    expect(html).toContain('4111');
    expect(html).toContain('123');
  });

  test('aadhaar stays masked and reads like the government card', () => {
    const html = face({ type: 'aadhaar', nickname: 'Mine', fields: aadhaar });
    expect(html).toContain('data-face="aadhaar"');
    expect(html).toContain('आधार');
    expect(html).toContain('MALE');
    expect(html).toContain('9012');
    expect(html).not.toContain('1234');
  });

  test('driving licence and passport faces mask the primary number', () => {
    const dl = face({
      type: 'dl',
      nickname: 'Mine',
      fields: [
        { key: 'name', value: 'Rahul Sharma' },
        { key: 'number', value: 'KA0120190001234' },
      ],
    });
    expect(dl).toContain('data-face="dl"');
    expect(dl).toContain('Indian Union Driving Licence');
    expect(dl).toContain('1234');
    expect(dl).not.toContain('KA01');

    const passport = face({
      type: 'passport',
      nickname: 'Travel',
      fields: [{ key: 'number', value: 'A1234567' }],
    });
    expect(passport).toContain('data-face="passport"');
    expect(passport).toContain('Passport');
    expect(passport).toContain('4567');
    expect(passport).not.toContain('A123');
  });
});
