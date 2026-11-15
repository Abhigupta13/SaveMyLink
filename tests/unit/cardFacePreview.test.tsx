import { readFileSync, writeFileSync } from 'node:fs';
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

describe('card face markup', () => {
  test('a bank card hides the number and names the bank', () => {
    const html = renderToStaticMarkup(
      <CardFace type="payment" nickname="Salary" fields={hdfc} />,
    );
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
    const html = renderToStaticMarkup(
      <CardFace type="payment" nickname="Salary" fields={hdfc} revealed />,
    );
    expect(html).toContain('4111');
    expect(html).toContain('123');
  });

  test('aadhaar stays masked and reads like the government card', () => {
    const html = renderToStaticMarkup(
      <CardFace type="aadhaar" nickname="Mine" fields={aadhaar} />,
    );
    expect(html).toContain('data-face="aadhaar"');
    expect(html).toContain('आधार');
    expect(html).toContain('MALE');
    expect(html).toContain('9012');
    expect(html).not.toContain('1234');
  });

  test('writes a local gallery for a screenshot', () => {
    const cards = [
      <CardFace key="h" type="payment" nickname="Salary" fields={hdfc} />,
      <CardFace key="i" type="payment" nickname="Amazon" fields={[
        { key: 'holder', value: 'Abhishek Kumar' },
        { key: 'number', value: '5425233430109903' },
        { key: 'expiry', value: '12/29' },
        { key: 'bank', value: 'ICICI' },
      ]} revealed />,
      <CardFace key="s" type="payment" nickname="SBI debit" fields={[
        { key: 'holder', value: 'R. Kumar' },
        { key: 'number', value: '6521661234567891' },
        { key: 'expiry', value: '04/27' },
        { key: 'bank', value: 'SBI' },
      ]} />,
      <CardFace key="a" type="aadhaar" nickname="Mine" fields={aadhaar} />,
      <CardFace key="o" type="aadhaar" nickname="Mine" fields={aadhaar} revealed />,
      <CardFace key="p" type="pan" nickname="PAN" fields={[
        { key: 'name', value: 'Abhishek Kumar' },
        { key: 'number', value: 'ABCDE1234F' },
        { key: 'dob', value: '01/01/1994' },
      ]} revealed />,
    ];
    const css = readFileSync('src/styles/cards.css', 'utf8');
    const body = cards.map(card => `<section class="slot">${renderToStaticMarkup(card)}</section>`).join('\n');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      body { margin: 0; padding: 28px; background: #12141a; font-family: "Segoe UI", sans-serif; }
      .grid { display: grid; grid-template-columns: 420px 420px; gap: 22px; width: 880px; }
      .slot { width: 420px; }
      ${css}
    </style></head><body><div class="grid">${body}</div></body></html>`;
    writeFileSync('scripts/_preview-cards.html', html);
    expect(html).toContain('आधार');
  });
});
