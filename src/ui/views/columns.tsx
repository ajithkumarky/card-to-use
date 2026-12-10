import { ColumnMap, ParsedFile } from '../../core/parse';
import { matchCardLabel } from '../../core/recommend';
import { type Card, type Transaction } from '../../core/types';
import { fullName } from '../format';
import { COLUMN_HELP, sampleValues } from '../columnGuide';


interface ColumnsProps {
  /** Set when more than one file was added: lets the person pick which file's columns to edit. */
  files?: { id: string; name: string }[];
  activeId?: string;
  onActive?: (id: string) => void;
  file: ParsedFile;
  cols: ColumnMap;
  onCols: (c: ColumnMap) => void;
  negative: boolean;
  onNegative: (v: boolean) => void;
  months: number;
  onMonths: (m: number) => void;
  transactions: Transaction[];
  held: Card[];
  cardLabels: Record<string, string>;
  onCardLabel: (label: string, id: string) => void;
  /** Restarts the step-by-step mapping. */
  onGuide?: () => void;
}

const FIELDS: [keyof ColumnMap, string][] = [
  ['date', 'Date'],
  ['description', 'Description or merchant'],
  ['amount', 'Amount'],
  ['debit', 'Debit (if separate)'],
  ['credit', 'Credit (if separate)'],
  ['category', 'Bank category'],
  ['card', 'Card used'],
];

export function ColumnsView({ files, activeId, onActive, file, cols, onCols, negative, onNegative, months, onMonths, transactions, held, cardLabels, onCardLabel, onGuide }: ColumnsProps) {
  const labels = [...new Set(transactions.map((t) => t.cardLabel).filter(Boolean))];
  const separate = cols.debit >= 0 || cols.credit >= 0;
  return (
    <section>
      <h2>Columns found in your file</h2>
      {files && (
        <label className="map">
          Which file
          <select value={activeId} onChange={(e) => onActive?.(e.target.value)}>
            {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
      )}
      <p className="sub">
        The app read your file’s header row and matched these columns. Each line says what the column is used for and shows a few values from it. Change
        any that look wrong.
        {onGuide && (
          <>
            {' '}
            <button className="linkish" onClick={onGuide}>Walk me through it instead</button>
          </>
        )}
      </p>
      <ul className="colsum">
        {FIELDS.filter(([k]) => !(k === 'amount' && separate && cols.amount < 0)).map(([k]) => {
          const help = COLUMN_HELP[k];
          const found = cols[k] >= 0;
          const needed = help.required && !found && !(k === 'amount' && cols.debit >= 0);
          const eg = sampleValues(file, cols[k]);
          return (
            <li key={k}>
              <div className="what">
                <span className={`st ${found ? 'ok' : needed ? 'miss' : ''}`}>{found ? '✓ Found' : needed ? 'Needed' : 'Not found, optional'}</span>{' '}
                <b>{help.label}</b>
                <span className="eg">{help.why}</span>
                {eg.length > 0 && <span className="eg">From “{file.headers[cols[k]] || `Column ${cols[k] + 1}`}”: {eg.join(' · ')}</span>}
              </div>
              <select id={`col-${k}`} aria-label={help.label} value={cols[k]} onChange={(e) => onCols({ ...cols, [k]: +e.target.value })}>
                <option value={-1}>None</option>
                {file.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
              </select>
            </li>
          );
        })}
      </ul>
      <div className="map">
        {!separate && (
          <label>
            Purchases show as
            <select id="col-sign" value={negative ? '1' : '0'} onChange={(e) => onNegative(e.target.value === '1')}>
              <option value="0">Positive amounts</option>
              <option value="1">Negative amounts</option>
            </select>
            <small>{negative ? 'Positive numbers are treated as refunds or payments.' : 'Negative numbers are treated as refunds or payments.'}</small>
          </label>
        )}
        <label>
          Months covered
          <input id="col-months" type="number" min="0.5" step="0.5" value={months} onChange={(e) => onMonths(Math.max(0.5, +e.target.value || 1))} />
        </label>
      </div>
      {labels.length > 0 && held.length > 0 && (
        <>
          <h3>Which card is which?</h3>
          <p className="note">Used to work out what you earn today. Purchases on a card you don’t match are counted at 1¢ per dollar.</p>
          <div className="map">
            {labels.slice(0, 20).map((l) => (
              <label key={l}>
                “{l}”
                <select value={(Object.prototype.hasOwnProperty.call(cardLabels, l) ? cardLabels[l] : undefined) ?? matchCardLabel(l, held)?.id ?? ''} onChange={(e) => onCardLabel(l, e.target.value)}>
                  <option value="">Not one of my cards</option>
                  {held.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}
                </select>
              </label>
            ))}
          </div>
        </>
      )}
      <h3>First rows</h3>
      <div className="scroll">
        <table>
          <thead><tr>{file.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {file.rows.slice(0, 6).map((r, i) => (
              <tr key={i}>{file.headers.map((_, j) => <td key={j}>{r[j] instanceof Date ? (r[j] as Date).toISOString().slice(0, 10) : String(r[j] ?? '')}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

