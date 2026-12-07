import { describe, expect, it } from 'vitest';
import { categorize } from '../src/core/categories';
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

  it('parses a Post/Trans/Ref # layout: uses the trans date, drops the ref number and reward redemptions', () => {
    const lines = [
      'December 2026 Statement 11/06/2026 - 12/05/2026 Page 2 of 4',
      'Transactions',
      'Payments and Other Credits',
      'Post Trans Ref # Transaction Description Amount',
      '11/20 REWARDS REDEEMED FOR STATEMENT CREDIT $10.00CR',
      '12/02 0000 INTERNET PAYMENT THANK YOU $500.00CR',
      'Purchases and Other Debits',
      'Post Trans Ref # Transaction Description Amount',
      '11/09 11/08 8515 AMAZON MKTPL*ABC123 Amzn.com/bill WA $20.69',
      '11/10 11/09 4343 SMITHS MARKET #12 SPRINGFIELD WI $31.88',
      '11/12 11/10 6089 TST* THE CORNER TAP SPRINGFIELD WI $130.00',
      '11/12 11/11 3351 SPRINGFIELD SWEETS SPRINGFIELD WI $23.09',
      '11/13 11/12 3773 1116 GREAT CLIPS AT OA SPRINGFIELD WI $27.00',
    ];
    const parsed = parsePdfLines(lines);
    expect(parsed.rowCount).toBe(5);
    const tx = toTransactions(readTable(parsed.table));
    expect(tx.map((t) => t.description)).toEqual([
      'AMAZON MKTPL*ABC123 Amzn.com/bill WA',
      'SMITHS MARKET #12 SPRINGFIELD WI',
      'TST* THE CORNER TAP SPRINGFIELD WI',
      'SPRINGFIELD SWEETS SPRINGFIELD WI',
      '1116 GREAT CLIPS AT OA SPRINGFIELD WI',
    ]);
    expect(parsed.table[1][0]).toBe('2026-11-08');
    expect(tx.map((t) => categorize(t.description, ''))).toEqual(['amazon', 'groceries', 'dining', 'dining', 'other']);
  });

  it('keeps only purchases and refunds on other issuers: no fees, interest, reward redemptions or payments', () => {
    const rows = (lines: string[]) => toTransactions(readTable(parsePdfLines(lines).table)).map((t) => [t.description, t.amount]);

    expect(rows(['American Express Gold Card', 'Closing Date 11/25/26', 'Payments and Credits',
      '11/02/26 AUTOPAY PAYMENT - THANK YOU -$500.00', '11/04/26 MEMBERSHIP REWARDS STATEMENT CREDIT -$25.00',
      'New Charges', '11/03/26* TRADER JOE S #123 $64.20', '11/05/26 MEMBERSHIP FEE $250.00', '11/25/26 LATE PAYMENT FEE $39.00',
      '11/25/26 INTEREST CHARGE ON PURCHASES $15.00'])).toEqual([['TRADER JOE S #123', 64.2]]);

    expect(rows(['Citi Double Cash Card', 'Billing Period: 10/15/26-11/14/26', 'Payments, Credits and Adjustments',
      '11/02 11/02 ONLINE PAYMENT, THANK YOU -$500.00', '11/05 11/05 AMAZON RETURN -$15.00', '11/06 11/06 CASH BACK REDEMPTION -$20.00',
      'Standard Purchases', '10/20 10/21 STARBUCKS 800-782-7282 CA $5.40', '11/14 11/14 PURCHASES INTEREST $9.99'])).toEqual([
      ['AMAZON RETURN', -15], ['STARBUCKS 800-782-7282 CA', 5.4],
    ]);

    expect(rows(['Capital One Venture X', 'Oct 29, 2026 - Nov 28, 2026', 'Transactions',
      'Nov 2 Nov 3 CAPITAL ONE MOBILE PYMT - $500.00', 'Nov 4 Nov 5 CASH BACK REDEMPTION - $20.00', 'Nov 6 Nov 7 COSTCO WHSE #0421 $142.88',
      'Nov 28 Nov 28 ANNUAL FEE $395.00'])).toEqual([['COSTCO WHSE #0421', 142.88]]);

    expect(rows(['Discover it Cash Back', 'Open Date: 10/15/2026 Close Date: 11/14/2026', 'Payments and Credits',
      '11/02 11/02 INTERNET PAYMENT - THANK YOU -$500.00', '11/05 11/05 CASHBACK BONUS REDEMPTION -$25.00', '11/06 11/06 STATEMENT CREDIT -$10.00',
      'Purchases', '10/20 10/21 TARGET T-1234 $20.00', '11/14 INTEREST CHARGED ON PURCHASES $3.00'])).toEqual([['TARGET T-1234', 20]]);

    expect(rows(['Wells Fargo Active Cash', 'Statement Closing Date 11/28/2026', 'Payments',
      '11/02 11/02 24692166A02R53D8Z AUTOMATIC PAYMENT - THANK YOU 500.00', 'Purchases, Balance Transfers & Other Charges',
      '11/04 11/05 24445006304100004031234 STARBUCKS 08812 SEATTLE WA 5.40', '11/28 PURCHASE INTEREST CHARGE 4.00'])).toEqual([['STARBUCKS 08812 SEATTLE WA', 5.4]]);
  });
});
