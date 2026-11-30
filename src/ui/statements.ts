import type { ColumnMap, ParsedFile } from '../core/parse';

/** One statement the person added: its rows, and the column choices made for it. */
export interface Statement {
  id: string;
  name: string;
  file: ParsedFile;
  cols: ColumnMap;
  negative: boolean;
}
let nextId = 0;
export const statementFrom = (name: string, file: ParsedFile): Statement => ({ id: `f${nextId++}`, name, file, cols: file.columns, negative: file.purchasesNegative });
