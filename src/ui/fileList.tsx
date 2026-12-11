import type { Transaction } from '../core/types';
import { REGION } from '../core/region';

export interface FileRow {
  id: string;
  name: string;
  purchases: Transaction[];
  /** True while the column questions for this file are still unanswered. */
  needsColumns: boolean;
}

const day = (d: Date) => d.toLocaleDateString(REGION.locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function range(txns: Transaction[]): string {
  const times = txns.map((t) => t.date?.getTime()).filter((t): t is number => t !== undefined);
  if (!times.length) return 'no dates';
  const from = new Date(Math.min(...times));
  const to = new Date(Math.max(...times));
  return +from === +to ? day(from) : `${day(from)} to ${day(to)}`;
}

/** The statements added so far, each with its purchases and dates, and a button to take it out again. */
export function FileList({ files, duplicates, onRemove }: { files: FileRow[]; duplicates: number; onRemove: (id: string) => void }) {
  return (
    <>
      <ul className="file-list" aria-label="Files added">
        {files.map((f) => (
          <li key={f.id}>
            <span>
              <b>{f.name}</b>
              <small>
                {f.needsColumns ? 'Columns not set yet' : `${f.purchases.length} purchase${f.purchases.length === 1 ? '' : 's'} · ${range(f.purchases)}`}
              </small>
            </span>
            <button className="linkish" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.id)}>Remove</button>
          </li>
        ))}
      </ul>
      {duplicates > 0 && (
        <p className="note">
          {duplicates} purchase{duplicates === 1 ? '' : 's'} appeared in more than one file (same day, amount and merchant) and {duplicates === 1 ? 'was' : 'were'}{' '}
          counted once.
        </p>
      )}
    </>
  );
}
