import { libraryCards } from './catalog';
import { REGION } from './region';
import { NOT_PURCHASE_PATTERN, PAYMENT_PATTERN } from './categories';
import type { Table } from './parse';
import type { Card } from './types';

/** One positioned text fragment from a PDF page (PDF coordinates: y grows upward). */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width?: number;
}

export interface PdfPage {
  width: number;
  items: PdfTextItem[];
}

export interface PdfParseResult {
  table: Table;
  cardName: string;
  rowCount: number;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const expandYear = (y: number) => (y < 100 ? 2000 + y : y);
const validMonthDay = (m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

/**
 * Reconstructs logical text lines from positioned PDF text items.
 * Groups fragments within ~3.5pt vertically, sorts top-to-bottom and left-to-right,
 * and splits rare two-column lines that hold two full date+amount rows side by side.
 */
export function extractPdfLines(pages: PdfPage[]): string[] {
  const lines: string[] = [];
  for (const page of pages) {
    const clean = page.items.filter((it) => it.str.trim().length > 0);
    if (!clean.length) continue;

    // Sort top-to-bottom (descending PDF y), then left-to-right (ascending x).
    const sorted = [...clean].sort((a, b) => (Math.abs(b.y - a.y) > 3.5 ? b.y - a.y : a.x - b.x));

    const bands: PdfTextItem[][] = [];
    for (const item of sorted) {
      const last = bands[bands.length - 1];
      if (last && Math.abs(last[0].y - item.y) <= 3.5) last.push(item);
      else bands.push([item]);
    }

    for (const band of bands) {
      band.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEnd = -Infinity;
      for (const it of band) {
        const piece = it.str.trim();
        if (!piece) continue;
        if (!line) {
          line = piece;
        } else {
          const gap = it.x - prevEnd;
          line += gap > 14 ? '  ' : ' ';
          line += piece;
        }
        prevEnd = it.x + (it.width ?? piece.length * 5);
      }
      if (!line) continue;
      for (const part of splitDualColumnLine(line)) lines.push(part);
    }
  }
  return lines;
}

/** Splits a line only when two independent "MM/DD ... amount" rows sit side by side across columns. */
function splitDualColumnLine(line: string): string[] {
  const m = line.match(/^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s+.+?\s+-?\$?[\d,]+\.\d{2}(?:\s*CR)?)\s{2,}(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s+.+?\s+-?\$?[\d,]+\.\d{2}(?:\s*CR)?)$/i);
  return m ? [m[1].trim(), m[2].trim()] : [line];
}

export interface StatementPeriod {
  startYear: number;
  startMonth: number;
  endYear: number;
  endMonth: number;
}

/** Finds the statement billing period or closing date in the top lines so MM/DD dates get the right year (including Dec→Jan rollover). */
export function detectStatementPeriod(lines: string[], fallbackYear = new Date().getFullYear()): StatementPeriod {
  const head = lines.slice(0, 120).join(' \n ');

  // Numeric range: "12/15/2026 - 01/14/2027" or "12/15/26 – 01/14/27"
  const numRange = head.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*(?:-|–|—|to|through)\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i);
  if (numRange) {
    const sm = +numRange[1], sy = expandYear(+numRange[3]);
    const em = +numRange[4], ey = expandYear(+numRange[6]);
    if (sm >= 1 && sm <= 12 && em >= 1 && em <= 12) return { startYear: sy, startMonth: sm, endYear: ey, endMonth: em };
  }

  // Named-month range: "Dec 15, 2026 - Jan 14, 2027" or "Oct 29 - Nov 28, 2026"
  const monRange = head.match(/\b([A-Za-z]{3,9})\.?\s+\d{1,2}(?:,?\s*(\d{4}))?\s*(?:-|–|—|to|through)\s*([A-Za-z]{3,9})\.?\s+\d{1,2},?\s*(\d{4})\b/);
  if (monRange) {
    const sm = MONTHS[monRange[1].toLowerCase()];
    const em = MONTHS[monRange[3].toLowerCase()];
    const ey = +monRange[4];
    const sy = monRange[2] ? +monRange[2] : sm && em && sm > em ? ey - 1 : ey;
    if (sm && em) return { startYear: sy, startMonth: sm, endYear: ey, endMonth: em };
  }

  // Single closing / statement date: "Closing Date 01/14/2027" or "Statement Date: November 28, 2026"
  const closingNum = head.match(/(?:closing|statement|billing)\s+date[:\s]+(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i);
  if (closingNum) {
    const em = +closingNum[1], ey = expandYear(+closingNum[3]);
    if (em >= 1 && em <= 12) return { startYear: em === 1 ? ey - 1 : ey, startMonth: em === 1 ? 12 : em - 1, endYear: ey, endMonth: em };
  }
  const closingMon = head.match(/(?:closing|statement|billing)\s+date[:\s]+([A-Za-z]{3,9})\.?\s+\d{1,2},?\s*(\d{4})/i);
  if (closingMon) {
    const em = MONTHS[closingMon[1].toLowerCase()];
    const ey = +closingMon[2];
    if (em) return { startYear: em === 1 ? ey - 1 : ey, startMonth: em === 1 ? 12 : em - 1, endYear: ey, endMonth: em };
  }

  // Fallback: first explicit 20xx year in header
  const anyYear = head.match(/\b(20\d{2})\b/);
  const y = anyYear ? +anyYear[1] : fallbackYear;
  return { startYear: y, startMonth: 1, endYear: y, endMonth: 12 };
}

function resolveYear(month: number, period: StatementPeriod): number {
  if (period.startYear !== period.endYear) {
    return month >= period.startMonth ? period.startYear : period.endYear;
  }
  // Single closing month early in the year (e.g. Jan statement carrying Dec transactions)
  if (period.endMonth <= 2 && month >= 11) return period.endYear - 1;
  return period.endYear;
}

/** Recognizes which card a PDF statement belongs to from page 1–2 text, matching the most specific card name first. */
export function detectCardFromPdf(lines: string[], catalog: Card[] = libraryCards): string {
  const hay = lines.slice(0, 120).join(' ').toLowerCase().replace(/[®™©]/g, '');
  if (!hay.trim()) return '';

  const candidates: { card: Card; needle: string; needsIssuer: boolean }[] = [];
  for (const card of catalog) {
    const issuer = card.issuer.toLowerCase();
    const full = card.name.toLowerCase().startsWith(issuer) ? card.name.toLowerCase() : `${issuer} ${card.name.toLowerCase()}`;
    candidates.push({ card, needle: full, needsIssuer: false });
    if (card.name.length >= 6) {
      const generic = /^(gold|platinum|green|blue|savor|venture|quicksilver|obsidian|palladium|cash\+|active cash|double cash|custom cash)$/i.test(card.name);
      candidates.push({ card, needle: card.name.toLowerCase(), needsIssuer: generic });
    }
    for (const alias of card.aliases) {
      if (alias.length >= 6) candidates.push({ card, needle: alias.toLowerCase(), needsIssuer: !alias.toLowerCase().includes(issuer) && alias.length < 12 });
    }
  }

  // Longest needle wins so "Chase Sapphire Reserve" beats "Sapphire" and "Capital One Venture X" beats "Venture".
  candidates.sort((a, b) => b.needle.length - a.needle.length);
  for (const c of candidates) {
    const escaped = c.needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i');
    if (!re.test(hay)) continue;
    if (c.needsIssuer) {
      const issuerWord = c.card.issuer.toLowerCase().split(/\s+/)[0];
      const issuerMatch = hay.includes(c.card.issuer.toLowerCase()) || (issuerWord === 'american' && /\bamex\b/i.test(hay));
      if (!issuerMatch) continue;
    }
    return c.card.name;
  }
  return '';
}

const SKIP_LINE = /^(previous|new|statement|ending|opening|average|minimum|total|subtotal|fees?\s+charged|interest\s+charged|available\s+credit|credit\s+(?:limit|access\s+line)|account\s+summary|payment\s+due|page\s+\d+|trans(?:action)?\s+date|post(?:ing)?\s+date|date\s+of\s+trans|merchant\s+name|description\s+amount|year[- ]to[- ]date|totals\s+year)/i;
const SUMMARY_MID = /\b(?:total\s+(?:purchases|fees|interest|payments|credits|new\s+charges|for\s+this\s+period|transactions)|interest\s+charge\s+on\s+purchases|previous\s+balance|new\s+balance|minimum\s+payment\s+due)\b/i;

const PAYMENTS_HEADER = /^(?:payments?\s*(?:and|&|\/)\s*(?:other\s+)?credits?|payments?\s+and\s+adjustments?|account\s+credits?)\b/i;
const PURCHASES_HEADER = /^(?:purchases?|standard\s+purchases?|new\s+charges?|transactions?|account\s+activity|other\s+charges?|card\s+purchases?)\b/i;

interface ParsedDatePrefix {
  iso: string;
  rest: string;
}

/** Parses one or two leading dates (Trans Date + optional Post Date) in MM/DD, MM/DD/YY(YY), or Mon DD format. */
function takeLeadingDates(line: string, period: StatementPeriod, postFirst = false): ParsedDatePrefix | null {
  const takeOne = (s: string): ParsedDatePrefix | null => {
    // Day-first countries also write 03-04-2026 and 03.04.2026, and Indian statements follow the date with a time ("03/04/2026| 14:33").
    const num = s.match(REGION.dayFirst ? /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\*?\|?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?(?=\s+)/ : /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\*?(?=\s+)/);
    if (num) {
      const [m, d] = REGION.dayFirst ? [+num[2], +num[1]] : [+num[1], +num[2]];
      if (!validMonthDay(m, d)) return null;
      const y = num[3] ? expandYear(+num[3]) : resolveYear(m, period);
      return { iso: `${y}-${pad2(m)}-${pad2(d)}`, rest: s.slice(num[0].length).trim() };
    }
    // "03 Apr 2026", "03-Apr-26": day first, in every country.
    const dayMon = s.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})\.?[ ,-]+(\d{2,4})\*?(?=\s+)/);
    if (dayMon) {
      const m = MONTHS[dayMon[2].toLowerCase()];
      const d = +dayMon[1];
      if (m && validMonthDay(m, d)) return { iso: `${expandYear(+dayMon[3])}-${pad2(m)}-${pad2(d)}`, rest: s.slice(dayMon[0].length).trim() };
    }
    const mon = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s*(\d{2,4}))?\*?(?=\s+)/);
    if (mon) {
      const m = MONTHS[mon[1].toLowerCase()];
      const d = +mon[2];
      if (!m || !validMonthDay(m, d)) return null;
      const y = mon[3] ? expandYear(+mon[3]) : resolveYear(m, period);
      return { iso: `${y}-${pad2(m)}-${pad2(d)}`, rest: s.slice(mon[0].length).trim() };
    }
    return null;
  };

  const first = takeOne(line);
  if (!first) return null;
  // Many banks (Capital One, Citi, BofA, Wells Fargo) list both Trans Date and Post Date: consume the second date if present.
  const second = takeOne(first.rest);
  // U.S. Bank lists "Post Date, Trans Date": the purchase happened on the second date.
  return second ? { iso: postFirst ? second.iso : first.iso, rest: second.rest } : first;
}

/** Extracts the transaction amount at the end of a line, handling $, commas, negatives, parentheses, and CR. */
function takeTrailingAmount(rest: string): { description: string; amount: number } | null {
  // Amounts may carry $, ₹, £, "Rs." or INR in front (HDFC's PDFs print ₹ as "C"), and "Dr" (spent) or "Cr" (credited) behind.
  const m = rest.match(/^(.*?)\s+(\(?[-−+]?\s*(?:[$₹£C]|Rs\.?|INR)?\s*[\d,]+\.\d{2}[-−]?\)?(?:\s*(?:CR|DR)\.?)?)$/i);
  if (!m) return null;
  let desc = m[1].trim();
  const raw = m[2].trim();
  const neg = /^\(.*\)$/.test(raw) || /^[-−]/.test(raw.replace(/[$₹£]|Rs\.?|INR|C(?=\s*\d)/gi, '').trim()) || /[-−]$/.test(raw) || /\bCR\.?$/i.test(raw);
  const val = parseFloat((raw.match(/\d[\d,]*\.\d{2}/)?.[0] ?? '').replace(/,/g, ''));
  if (!Number.isFinite(val) || val === 0 || val > (REGION.currency === 'INR' ? 5_000_000 : 500_000)) return null;

  // Strip Apple Card Daily Cash trailing columns: "2%  $0.48"
  desc = desc.replace(/\s+\d+(?:\.\d+)?%\s+\$?[\d,]+\.\d{2}$/, '').trim();
  // Strip Bank of America trailing 4-digit ref + 4-digit account number: "1234  5678"
  desc = desc.replace(/\s+\d{4}\s+\d{4}$/, '').trim();
  // Strip leading long numeric reference code (Wells Fargo / some Citi layouts)
  desc = desc.replace(/^[A-Z0-9]{15,}\s+/i, '').trim();

  if (desc.length < 2 || !/[a-z]/i.test(desc)) return null;
  return { description: desc, amount: neg ? -val : val };
}

/**
 * Turns reconstructed PDF statement lines into a standard TapRight Table (`Date, Description, Amount[, Card]`).
 * Positive amounts represent purchases; negative amounts represent credits/refunds.
 */
export function parsePdfLines(lines: string[], opts: { catalog?: Card[]; fallbackYear?: number } = {}): PdfParseResult {
  const period = detectStatementPeriod(lines, opts.fallbackYear);
  const cardName = detectCardFromPdf(lines, opts.catalog ?? libraryCards);

  const rows: Table = [cardName ? ['Date', 'Description', 'Amount', 'Card'] : ['Date', 'Description', 'Amount']];
  let inPayments = false;
  // U.S. Bank style columns: "Post Trans Ref # Transaction Description Amount".
  const head = lines.join('\n');
  const hasRefColumn = /\bRef\s*#\s+Transaction\s+Description/i.test(head);
  const postFirst = /^\s*Post(?:ing)?\s+(?:Date\s+)?Trans(?:action)?\b/im.test(head);

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) continue;

    // Track major section headings so Payments/Credits sections aren't mistaken for purchases.
    if (PAYMENTS_HEADER.test(line) && line.length < 60 && !/\d+\.\d{2}$/.test(line)) {
      inPayments = true;
      continue;
    }
    if (PURCHASES_HEADER.test(line) && line.length < 60 && !/\d+\.\d{2}$/.test(line)) {
      inPayments = false;
      continue;
    }
    if (SKIP_LINE.test(line) || SUMMARY_MID.test(line)) continue;

    const dated = takeLeadingDates(line, period, postFirst);
    if (!dated) continue;
    const parsed = takeTrailingAmount(dated.rest);
    if (!parsed) continue;

    // Drop the 4-digit reference number that sits between the dates and the merchant name.
    const description = hasRefColumn ? parsed.description.replace(/^\d{4}\s+(?=\S)/, '') : parsed.description;
    let { amount } = parsed;
    if (PAYMENT_PATTERN.test(description) || NOT_PURCHASE_PATTERN.test(description)) continue;
    // Lines listed inside a Payments & Credits section without an explicit minus sign are statement credits, not purchases.
    if (inPayments && amount > 0) amount = -amount;

    const amountStr = amount < 0 ? `-${Math.abs(amount).toFixed(2)}` : amount.toFixed(2);
    rows.push(cardName ? [dated.iso, description, amountStr, cardName] : [dated.iso, description, amountStr]);
  }

  return { table: rows, cardName, rowCount: rows.length - 1 };
}

export function parsePdfPages(pages: PdfPage[], opts: { catalog?: Card[]; fallbackYear?: number } = {}): PdfParseResult {
  return parsePdfLines(extractPdfLines(pages), opts);
}
