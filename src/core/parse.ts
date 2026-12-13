import { REGION } from './region';
import { NOT_PURCHASE_CATEGORY, NOT_PURCHASE_PATTERN, PAYMENT_PATTERN } from './categories';
import type { Transaction } from './types';

export type Cell = string | number | boolean | Date | null | undefined;
export type Table = Cell[][];

export interface ColumnMap {
  date: number;
  description: number;
  amount: number;
  debit: number;
  credit: number;
  category: number;
  card: number;
}

export interface ParsedFile {
  headers: string[];
  rows: Table;
  columns: ColumnMap;
  /** True when purchases are negative numbers in the amount column (Chase style). */
  purchasesNegative: boolean;
  /**
   * The same guess made per card label, for files that combine exports from banks with different sign conventions.
   * Used while the file-wide setting is left as guessed.
   */
  negativeByCard: Record<string, boolean>;
}

const HEADER_WORDS = /date|desc|merchant|payee|amount|debit|credit|categ|card|account|name|memo|details|narration|particulars|withdrawal|deposit|money (in|out)|paid (in|out)/i;

const text = (c: Cell): string => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? '')).trim();

/** Picks the header row: the row near the top with the most header-like words. */
function findHeaderRow(table: Table): number {
  let best = 0;
  let bestScore = -1;
  table.slice(0, 15).forEach((row, i) => {
    const score = row.filter((c) => HEADER_WORDS.test(text(c))).length;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

export function guessColumns(headers: string[]): ColumnMap {
  const find = (re: RegExp, not?: RegExp) => headers.findIndex((h) => re.test(h) && !(not && not.test(h)));
  const firstOf = (...idx: number[]) => idx.find((i) => i >= 0) ?? -1;
  const debit = find(/^debit|debit amount|withdrawal|money out|paid out|^charges?$/i);
  return {
    date: firstOf(find(/trans.*date|txn.*date/i), find(/^date$/i), find(/date/i, /post/i), find(/date/i), find(/^posted\b|^post(ing)?\b/i)),
    description: firstOf(find(/desc|narration|particulars|transaction details/i), find(/merchant|payee/i), find(/^name$|details|memo/i)),
    // An "Intl. Amount" column (the foreign-currency figure on ICICI statements) is not the amount charged in rupees.
    amount: debit >= 0 ? find(/^amount$|amount/i, /debit|credit/i) : firstOf(find(/amount|amt/i, /intl|international|foreign|forex|original|\bfx\b/i), find(/amount|amt/i)),
    debit,
    credit: find(/^credit|credit amount|deposit|money in|paid in/i, /card/i),
    category: find(/categ/i),
    card: firstOf(find(/^card$|card name|card used|card no|card number|last ?4/i, /member/i), find(/account/i)),
  };
}

export function parseAmount(c: Cell): number {
  if (typeof c === 'number') return c;
  const s = text(c);
  if (!s) return 0;
  const negative = /^\(.*\)$/.test(s) || /^-/.test(s.replace(/[$₹£\s]|rs\.?|inr/gi, '')) || /\bcr\b\.?$/i.test(s);
  // The number itself, so "Rs. 1,234.00 Dr" and "₹1,23,456.78" don't leave a stray "." in front.
  const n = parseFloat((s.match(/\d[\d,]*(?:\.\d+)?|\.\d+/)?.[0] ?? '').replace(/,/g, ''));
  if (!Number.isFinite(n)) return 0;
  return negative ? -n : n;
}

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseDate(c: Cell): Date | null {
  if (c instanceof Date) return isNaN(+c) ? null : c;
  if (typeof c === 'number' && c > 20000 && c < 80000) return new Date(Date.UTC(1899, 11, 30) + c * 864e5);
  const s = text(c);
  if (!s) return null;
  // Numeric dates: month first in the US ("04/03/2026" is 3 April), day first elsewhere ("04/03/2026" is 4 March).
  // Day-first countries also write them with dashes and dots ("04-03-2026", "04.03.26").
  const numeric = s.match(REGION.dayFirst ? /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/ : /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (numeric) {
    const y = +numeric[3] < 100 ? 2000 + +numeric[3] : +numeric[3];
    const [day, month] = REGION.dayFirst ? [+numeric[1], +numeric[2]] : [+numeric[2], +numeric[1]];
    return new Date(Date.UTC(y, month - 1, day));
  }
  // "03-Apr-2026", "3 Apr 26", "03 April 2026": common on Indian and UK statements, and the same in every country.
  const named = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s,-]+(\d{2,4})(?!\d)/);
  if (named) {
    const m = MONTH_NAMES.indexOf(named[2].slice(0, 3).toLowerCase());
    if (m >= 0) return new Date(Date.UTC(+named[3] < 100 ? 2000 + +named[3] : +named[3], m, +named[1]));
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
  const d = new Date(s);
  return isNaN(+d) ? null : d;
}

/** Signed amount as written in the file: positive means money out, before any sign flip. */
function rawAmount(row: Cell[], cols: ColumnMap): number {
  if (cols.debit >= 0 || cols.credit >= 0) {
    const debit = cols.debit >= 0 ? Math.abs(parseAmount(row[cols.debit])) : 0;
    const credit = cols.credit >= 0 ? Math.abs(parseAmount(row[cols.credit])) : 0;
    if (debit || credit) return debit - credit;
  }
  return cols.amount >= 0 ? parseAmount(row[cols.amount]) : 0;
}

/** True when no top row has header-like words but the first row starts like data (Wells Fargo exports have no header row). */
function isHeaderless(table: Table): boolean {
  const first = table[0] ?? [];
  if (table.slice(0, 15).some((r) => r.some((c) => HEADER_WORDS.test(text(c)) && !looksLikeDate(c) && !/^[\d.,$₹£()\s-]+$/.test(text(c))))) return false;
  return first.some(looksLikeDate);
}

/** For a file with no header row: the amount is the column of numbers, the description the longest text column. */
function guessByContent(rows: Table, columns: ColumnMap): void {
  const width = Math.max(0, ...rows.slice(0, 20).map((r) => r.length));
  const sample = rows.slice(0, 20);
  const stat = (i: number) => {
    const cells = sample.map((r) => text(r[i])).filter(Boolean);
    const numeric = cells.filter((c) => /^\(?-?[$₹£\d.,\s]+(\s?(dr|cr)\.?)?\)?$/i.test(c) && /\d/.test(c)).length;
    const avgLen = cells.reduce((n, c) => n + c.length, 0) / (cells.length || 1);
    return { cells: cells.length, numeric, avgLen };
  };
  for (let i = 0; i < width; i++) {
    if (i === columns.date) continue;
    const st = stat(i);
    if (columns.amount < 0 && st.cells && st.numeric >= st.cells * 0.8 && st.avgLen < 14) columns.amount = i;
  }
  let best = -1;
  let bestLen = 0;
  for (let i = 0; i < width; i++) {
    if (i === columns.date || i === columns.amount) continue;
    const st = stat(i);
    if (st.cells && st.numeric < st.cells * 0.5 && st.avgLen > bestLen && st.avgLen > 3) {
      best = i;
      bestLen = st.avgLen;
    }
  }
  if (columns.description < 0) columns.description = best;
}

/**
 * Indian exports often keep the amount unsigned and say "Dr" or "Cr" in a column of its own. When one column is nothing but
 * those flags, a "Cr" row gets " Cr" added to its amount, which `parseAmount` reads as money coming back. "Dr" rows are left as spent.
 */
function foldDebitCreditFlag(rows: Table, columns: ColumnMap): void {
  const width = Math.max(0, ...rows.slice(0, 20).map((r) => r.length));
  for (let i = 0; i < width; i++) {
    if (i === columns.amount) continue;
    const cells = rows.map((r) => text(r[i])).filter(Boolean);
    if (cells.length < 3 || !cells.every((c) => /^(dr|cr|d|c|debit|credit)\.?$/i.test(c))) continue;
    for (const r of rows) {
      if (/^(cr|c|credit)\.?$/i.test(text(r[i])) && !/\bcr\b|^-|^\(/i.test(text(r[columns.amount]))) r[columns.amount] = `${text(r[columns.amount])} Cr`;
    }
    return;
  }
}

export function readTable(table: Table): ParsedFile {
  const headerless = isHeaderless(table);
  const h = headerless ? -1 : findHeaderRow(table);
  const width = Math.max(0, ...table.slice(0, 20).map((r) => r.length));
  const headers = headerless ? Array.from({ length: width }, (_, i) => `Column ${i + 1}`) : (table[h] ?? []).map(text);
  const rows = table.slice(h + 1).filter((r) => r.some((c) => text(c) !== ''));
  const columns = guessColumns(headers);
  if (headerless) {
    columns.date = dateColumnByContent(rows, columns);
    guessByContent(rows, columns);
  }
  // Headers like "Posted On" or "When" don't say "date": find the column whose cells read as dates instead.
  if (columns.date < 0) columns.date = dateColumnByContent(rows, columns);
  const usesSeparateColumns = columns.debit >= 0 || columns.credit >= 0;
  if (!usesSeparateColumns && columns.amount >= 0) foldDebitCreditFlag(rows, columns);
  let purchasesNegative = false;
  const negativeByCard: Record<string, boolean> = {};
  if (!usesSeparateColumns && columns.amount >= 0) {
    const mostlyNegative = (rs: Table) => {
      const values = rs
        .filter((r) => !PAYMENT_PATTERN.test(text(r[columns.description])) && !NOT_PURCHASE_PATTERN.test(text(r[columns.description])))
        .map((r) => parseAmount(r[columns.amount]))
        .filter(Boolean);
      return values.filter((v) => v < 0).length > values.length / 2;
    };
    purchasesNegative = mostlyNegative(rows);
    if (columns.card >= 0) {
      const byCard = new Map<string, Table>();
      for (const r of rows) byCard.set(text(r[columns.card]), [...(byCard.get(text(r[columns.card])) ?? []), r]);
      // Only labels with a few rows give a reliable guess.
      for (const [label, rs] of byCard) if (rs.length >= 3) negativeByCard[label] = mostlyNegative(rs);
    }
  }
  return { headers, rows, columns, purchasesNegative, negativeByCard };
}

/** A cell that is clearly a date: a spreadsheet date, 11/02/2026, 2026-11-02 or Nov 2, 2026. Numbers never count. */
function looksLikeDate(c: Cell): boolean {
  if (c instanceof Date) return !isNaN(+c);
  const s = text(c);
  return (
    /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(s) ||
    /^\d{4}-\d{2}-\d{2}/.test(s) ||
    /^[A-Za-z]{3,9}\.? \d{1,2},? \d{4}$/.test(s) ||
    /^\d{1,2}[ -][A-Za-z]{3,9}\.?[ ,-]+\d{2,4}$/.test(s)
  );
}

/** The first column not already used whose first 20 non-empty cells are mostly dates, or -1. */
export function dateColumnByContent(rows: Table, cols: ColumnMap): number {
  const used = new Set(Object.values(cols).filter((i) => i >= 0));
  const width = Math.max(0, ...rows.slice(0, 20).map((r) => r.length));
  for (let i = 0; i < width; i++) {
    if (used.has(i)) continue;
    const cells = rows.map((r) => r[i]).filter((c) => text(c) !== '').slice(0, 20);
    if (cells.length && cells.filter(looksLikeDate).length >= cells.length * 0.8) return i;
  }
  return -1;
}

export function missingColumns(cols: ColumnMap): string[] {
  const missing: string[] = [];
  if (cols.description < 0) missing.push('description');
  if (cols.amount < 0 && cols.debit < 0) missing.push('amount');
  return missing;
}

export function toTransactions(file: ParsedFile, cols = file.columns, purchasesNegative = file.purchasesNegative): Transaction[] {
  if (missingColumns(cols).length) return [];
  const separate = cols.debit >= 0 || cols.credit >= 0;
  const out: Transaction[] = [];
  for (const row of file.rows) {
    const description = text(row[cols.description]);
    const bankCategory = cols.category >= 0 ? text(row[cols.category]) : '';
    if (PAYMENT_PATTERN.test(description) || NOT_PURCHASE_PATTERN.test(description) || NOT_PURCHASE_CATEGORY.test(bankCategory)) continue;
    let amount = rawAmount(row, cols);
    const label = cols.card >= 0 ? text(row[cols.card]) : '';
    // A combined file can mix sign conventions; trust each card's own guess unless the person changed the setting.
    const negative = purchasesNegative === file.purchasesNegative && cols === file.columns ? (file.negativeByCard[label] ?? purchasesNegative) : purchasesNegative;
    if (!separate && negative) amount = -amount;
    if (!amount) continue;
    out.push({
      date: cols.date >= 0 ? parseDate(row[cols.date]) : null,
      description,
      amount,
      bankCategory,
      cardLabel: label,
    });
  }
  return out;
}

/** Months covered by the transactions, to the nearest tenth, at least 1. */
export function monthsCovered(txns: Transaction[]): number {
  const times = txns.map((t) => t.date?.getTime()).filter((t): t is number => t !== undefined);
  if (times.length < 2) return 1;
  const days = (Math.max(...times) - Math.min(...times)) / 864e5 + 1;
  return Math.max(1, Math.round((days / 30.44) * 10) / 10);
}

/** The same purchase as written in two exports: same day, same amount, same merchant once case and punctuation are ignored. */
function sameKey(t: Transaction): string | null {
  if (!t.date) return null;
  return `${t.date.toISOString().slice(0, 10)}|${Math.round(t.amount * 100)}|${t.description.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
}

/**
 * Joins the purchases of several files, counting a purchase found in more than one file once.
 * Repeats within one file are real (two coffees on the same day), so each purchase is kept as many
 * times as the file with the most copies of it has. Undated purchases are never merged.
 */
export function combineFiles(lists: Transaction[][]): { transactions: Transaction[]; duplicates: number } {
  if (lists.length < 2) return { transactions: lists[0] ?? [], duplicates: 0 };
  const kept = new Map<string, number>();
  const out: Transaction[] = [];
  let duplicates = 0;
  for (const list of lists) {
    const seen = new Map<string, number>();
    for (const t of list) {
      const k = sameKey(t);
      if (k === null) {
        out.push(t);
        continue;
      }
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      if (n > (kept.get(k) ?? 0)) {
        kept.set(k, n);
        out.push(t);
      } else duplicates++;
    }
  }
  return { transactions: out, duplicates };
}
