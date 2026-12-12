import { describe, expect, test } from 'vitest';
import { mergeCardScans, readCardText, scanHasDetails } from '@/lib/cardScan';

const PAYMENT = `
HDFC BANK
DEBIT
4111 1111 1111 1111
VALID THRU 08/28
RAHUL SHARMA
CVV 123
ATM PIN 4321
`;

describe('card scan', () => {
  test('a payment photo fills the number, expiry, holder, bank, and kind', () => {
    const scan = readCardText('payment', PAYMENT);
    expect(scan.values.number).toBe('4111111111111111');
    expect(scan.values.expiry).toBe('08/28');
    expect(scan.values.holder).toBe('RAHUL SHARMA');
    expect(scan.values.bank).toBe('HDFC Bank');
    expect(scan.values.kind).toBe('debit');
    expect(scan.values.cvv).toBe('123');
    expect(scan.values.pin).toBeUndefined();
    expect(scan.nickname).toBe('HDFC Bank');
    expect(scanHasDetails(scan)).toBe(true);
  });

  test('a payment number must pass the check digit, and a stray pin is ignored', () => {
    const scan = readCardText('payment', 'VISA\n4111 1111 1111 1112\nATM PIN 9999\n123');
    expect(scan.values.number).toBeUndefined();
    expect(scan.values.pin).toBeUndefined();
    expect(scan.values.cvv).toBeUndefined();
    expect(scanHasDetails(scan)).toBe(false);
  });

  test('credit and debit together are left for the person to choose', () => {
    const scan = readCardText('payment', 'CREDIT DEBIT\n378282246310005\n08/2028');
    expect(scan.values.kind).toBeUndefined();
    expect(scan.values.number).toBe('378282246310005');
    expect(scan.values.expiry).toBe('08/28');
  });

  test('an unknown bank is left blank', () => {
    const scan = readCardText('payment', 'Neighbourhood branch 4\n4111 1111 1111 1111');
    expect(scan.values.bank).toBeUndefined();
    expect(scan.nickname).toBe('');
  });

  test('aadhaar keeps the 12-digit number and skips the 16-digit VID', () => {
    const scan = readCardText('aadhaar', `
Government of India
Name
Rahul Sharma
DOB: 15/08/1990
Male
1234 5678 9012
Address
12 MG Road
Bengaluru
VID 1234 5678 9012 3456
`);
    expect(scan.values.number).toBe('123456789012');
    expect(scan.values.name).toBe('Rahul Sharma');
    expect(scan.values.dob).toBe('15/08/1990');
    expect(scan.values.gender).toBe('Male');
    expect(scan.values.address).toBe('12 MG Road, Bengaluru');
    expect(scan.nickname).toBe('Rahul Sharma');
    expect(scan.values.number).not.toBe('1234567890123456');
  });

  test('a PAN is the ten-character number, not the father\'s name', () => {
    const scan = readCardText('pan', `
INCOME TAX DEPARTMENT
Permanent Account Number
ABCDE 1234 F
Name
RAHUL SHARMA
Father's Name
SURESH SHARMA
Date of Birth
15/08/1990
`);
    expect(scan.values.number).toBe('ABCDE1234F');
    expect(scan.values.name).toBe('RAHUL SHARMA');
    expect(scan.values.dob).toBe('15/08/1990');
    expect(scan.values.name).not.toContain('SURESH');
  });

  test('a driving licence photo fills the usual fields', () => {
    const scan = readCardText('dl', `
Union of India Driving Licence
DL No: KA01 20190001234
Name
RAHUL SHARMA
S/o Ramesh Sharma
Date of Birth
15/08/1990
Blood Group
B+
Date of Issue
10/06/2019
Valid Till
15/08/2040
Address
12 MG Road
Bengaluru
`);
    expect(scan.values.number).toBe('KA0120190001234');
    expect(scan.values.name).toBe('RAHUL SHARMA');
    expect(scan.values.relation).toBe('S/O Ramesh Sharma');
    expect(scan.values.dob).toBe('15/08/1990');
    expect(scan.values.bloodGroup).toBe('B+');
    expect(scan.values.issueDate).toBe('10/06/2019');
    expect(scan.values.validTill).toBe('15/08/2040');
    expect(scan.values.address).toBe('12 MG Road, Bengaluru');
    expect(scan.nickname).toBe('RAHUL SHARMA');
  });

  test('a passport photo reads the number and issue place', () => {
    const scan = readCardText('passport', `
REPUBLIC OF INDIA
Passport No Z9876543
Name
RAHUL SHARMA
Date of Birth
15/08/1990
Date of Expiry
14/03/2034
Place of Issue
Bengaluru
`);
    expect(scan.values.number).toBe('Z9876543');
    expect(scan.values.name).toBe('RAHUL SHARMA');
    expect(scan.values.dob).toBe('15/08/1990');
    expect(scan.values.expiry).toBe('14/03/2034');
    expect(scan.values.placeOfIssue).toBe('Bengaluru');
  });

  test('a voter card reads the EPIC', () => {
    const scan = readCardText('voter', `
ELECTION COMMISSION OF INDIA
EPIC NO
ABC1234567
Name
RAHUL SHARMA
Date of Birth
15/08/1990
Address
12 MG Road
`);
    expect(scan.values.epic).toBe('ABC1234567');
    expect(scan.values.name).toBe('RAHUL SHARMA');
    expect(scan.values.dob).toBe('15/08/1990');
    expect(scan.values.address).toBe('12 MG Road');
  });

  test('a custom card splits labels and caps the rows', () => {
    const scan = readCardText('custom', 'Gate code: 42\nWiFi: house-net\nLobby');
    expect(scan.custom.map(f => [f.label, f.value])).toEqual([
      ['Gate code', '42'],
      ['WiFi', 'house-net'],
      ['Line 3', 'Lobby'],
    ]);
    expect(scan.custom.every(f => f.secret === false)).toBe(true);
    const many = Array.from({ length: 17 }, (_, i) => `Row ${i}: ${i}`).join('\n');
    expect(readCardText('custom', many).custom).toHaveLength(16);
  });

  test('the second side keeps the first values and fills the gaps', () => {
    const front = readCardText('payment', 'HDFC BANK\nDEBIT\n4111 1111 1111 1111\nVALID THRU 08/28\nRAHUL SHARMA');
    const back = readCardText('payment', 'CVV 123\n4111 1111 1111 1111');
    const merged = mergeCardScans(front, back);
    expect(merged.values.number).toBe('4111111111111111');
    expect(merged.values.expiry).toBe('08/28');
    expect(merged.values.cvv).toBe('123');
    expect(merged.nickname).toBe('HDFC Bank');
    expect(mergeCardScans(front, readCardText('payment', ''))).toEqual(front);
  });

  test('custom lines from both sides stop at 16', () => {
    const first = readCardText('custom', Array.from({ length: 10 }, (_, i) => `Front ${i}: ${i}`).join('\n'));
    const second = readCardText('custom', Array.from({ length: 10 }, (_, i) => `Back ${i}: ${i}`).join('\n'));
    const merged = mergeCardScans(first, second);
    expect(merged.custom).toHaveLength(16);
    expect(merged.custom[0].label).toBe('Front 0');
    expect(merged.custom[10].label).toBe('Back 0');
    expect(merged.custom[15].key).toBe('f16');
  });

  test('blank text has nothing to fill', () => {
    expect(scanHasDetails(readCardText('payment', '   '))).toBe(false);
    expect(scanHasDetails(readCardText('custom', ''))).toBe(false);
  });
});
