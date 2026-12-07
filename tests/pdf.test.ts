import { describe, expect, it } from 'vitest';
import { detectCardFromPdf, detectStatementPeriod, extractPdfLines, parsePdfLines, parsePdfPages } from '../src/core/pdf';
import { readTable, toTransactions } from '../src/core/parse';

describe('PDF statement parsing', () => {
  it('detects billing periods including Dec→Jan year rollover', () => {
    const p1 = detectStatementPeriod(['Opening/Closing Date 12/15/26 - 01/14/27']);
    expect(p1).toEqual({ startYear: 2026, startMonth: 12, endYear: 2027, endMonth: 1 });

    const p2 = detectStatementPeriod(['Billing Cycle: Dec 15, 2026 – Jan 14, 2027']);
    expect(p2).toEqual({ startYear: 2026, startMonth: 12, endYear: 2027, endMonth: 1 });

    const p3 = detectStatementPeriod(['Statement Closing Date: 11/28/2026']);
    expect(p3.endYear).toBe(2026);
    expect(p3.endMonth).toBe(11);
  });

  it('auto-detects card names from page 1 text, preferring the most specific card', () => {
    expect(detectCardFromPdf(['CHASE SAPPHIRE PREFERRED®', 'Account Summary'])).toBe('Sapphire Preferred');
    expect(detectCardFromPdf(['Chase Sapphire Reserve', 'Account Summary'])).toBe('Sapphire Reserve');
    expect(detectCardFromPdf(['Capital One Venture X Rewards', 'Statement'])).toBe('Venture X');
    expect(detectCardFromPdf(['American Express Gold Card', 'Closing Date 11/20/26'])).toBe('Gold Card');
    expect(detectCardFromPdf(['Citi Costco Anywhere Visa® Card', 'Statement'])).toBe('Costco Anywhere Visa');
    expect(detectCardFromPdf(['Generic Local Credit Union Statement'])).toBe('');
  });

  it('parses a Chase PDF statement across a year boundary and filters payments & summaries', () => {
    const lines = [
      'CHASE SAPPHIRE PREFERRED',
      'Opening/Closing Date 12/15/26 - 01/14/27',
      'Previous Balance $1,200.00',
      'PAYMENTS AND OTHER CREDITS',
      '12/20 Payment Thank You - Web -1,200.00',
      '12/24 AMAZON MKTPL REFUND 19.99',
      'PURCHASE',
      '12/28 WHOLE FOODS MKT #10234 84.12',
      '01/04 STARBUCKS STORE 08812 6.45',
      'Total Purchases $90.57',
    ];
    const parsed = parsePdfLines(lines);
    expect(parsed.cardName).toBe('Sapphire Preferred');
    expect(parsed.rowCount).toBe(3);
    const txns = toTransactions(readTable(parsed.table));
    expect(txns).toHaveLength(3);
    expect(txns[0]).toMatchObject({ description: 'AMAZON MKTPL REFUND', amount: -19.99, cardLabel: 'Sapphire Preferred' });
    expect(txns[1]).toMatchObject({ description: 'WHOLE FOODS MKT #10234', amount: 84.12, cardLabel: 'Sapphire Preferred' });
    expect(txns[1].date?.toISOString().slice(0, 10)).toBe('2026-12-28');
    expect(txns[2]).toMatchObject({ description: 'STARBUCKS STORE 08812', amount: 6.45, cardLabel: 'Sapphire Preferred' });
    expect(txns[2].date?.toISOString().slice(0, 10)).toBe('2027-01-04');
  });

  it('parses Amex, Capital One, Citi, Bank of America, and Apple Card formats', () => {
    // Amex: MM/DD/YY* and $ amounts
    const amex = parsePdfLines([
      'American Express Gold Card',
      'Closing Date 11/25/26',
      'New Charges',
      '11/03/26* TRADER JOE S #123 $64.20',
      '11/05/26 DELTA AIR LINES $342.50',
    ]);
    expect(amex.cardName).toBe('Gold Card');
    expect(toTransactions(readTable(amex.table)).map((t) => [t.date?.toISOString().slice(0, 10), t.description, t.amount])).toEqual([
      ['2026-11-03', 'TRADER JOE S #123', 64.2],
      ['2026-11-05', 'DELTA AIR LINES', 342.5],
    ]);

    // Capital One: two Mon D dates
    const capOne = parsePdfLines([
      'Capital One Venture X',
      'Oct 29, 2026 - Nov 28, 2026',
      'Transactions',
      'Nov 4 Nov 5 COSTCO WHSE #0421 $142.88',
      'Nov 9 Nov 10 TARGET 00012345 $55.10',
    ]);
    expect(capOne.cardName).toBe('Venture X');
    expect(toTransactions(readTable(capOne.table)).map((t) => [t.date?.toISOString().slice(0, 10), t.description, t.amount])).toEqual([
      ['2026-11-04', 'COSTCO WHSE #0421', 142.88],
      ['2026-11-09', 'TARGET 00012345', 55.1],
    ]);

    // Bank of America: strips trailing ref + account 4-digit numbers
    const bofa = parsePdfLines([
      'Bank of America Customized Cash Rewards',
      'Statement Date: 11/28/2026',
      'Purchases and Adjustments',
      '11/04 11/05 SHELL OIL 5744 1234 5678 48.20',
    ]);
    expect(toTransactions(readTable(bofa.table))[0]).toMatchObject({ description: 'SHELL OIL 5744', amount: 48.2 });

    // Apple Card: strips Daily Cash % and $ columns before final amount
    const apple = parsePdfLines([
      'Apple Card',
      'November 1 – November 30, 2026',
      'Transactions',
      '11/04/2026 UBER *TRIP 2% $0.48 $24.00',
    ]);
    expect(apple.cardName).toBe('Apple Card');
    expect(toTransactions(readTable(apple.table))[0]).toMatchObject({ description: 'UBER *TRIP', amount: 24, cardLabel: 'Apple Card' });
  });

  it('reconstructs positioned PDF text items and splits dual-column transaction rows', () => {
    const pages = [
      {
        width: 612,
        items: [
          { str: 'Chase Sapphire Preferred', x: 40, y: 740, width: 140 },
          { str: '10/29/2026 - 11/28/2026', x: 40, y: 720, width: 120 },
          // Row with two side-by-side transactions on the same y-band
          { str: '11/02', x: 40, y: 650, width: 30 },
          { str: 'STARBUCKS', x: 80, y: 650, width: 65 },
          { str: '5.40', x: 240, y: 650, width: 24 },
          { str: '11/03', x: 320, y: 650, width: 30 },
          { str: 'TARGET', x: 360, y: 650, width: 45 },
          { str: '42.10', x: 520, y: 650, width: 30 },
        ],
      },
    ];
    const lines = extractPdfLines(pages);
    expect(lines.length).toBe(4);
    const parsed = parsePdfPages(pages);
    expect(parsed.rowCount).toBe(2);
    expect(toTransactions(readTable(parsed.table)).map((t) => [t.description, t.amount])).toEqual([
      ['STARBUCKS', 5.4],
      ['TARGET', 42.1],
    ]);
  });
});
