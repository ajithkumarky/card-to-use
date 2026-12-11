import { Mini } from './views/shared';
import { shortDate } from './views/shared';
import { daysUntil, nextReset, periodHeading, type PeriodTodo } from '../core/todos';
import { REGION } from '../core/region';

const dueText = (due: string, now: Date) => {
  const d = daysUntil(due, now);
  if (d < 0) return `Deadline was ${shortDate(due)}`;
  if (d === 0) return `Activate by today`;
  return `Activate by ${shortDate(due)} · ${d} day${d === 1 ? '' : 's'} left`;
};

/** Home: what your cards need this period, with a tick per card. Resets when the period turns over. */
export function TodoCard({ items, done, onToggle, now = new Date() }: { items: PeriodTodo[]; done: string[]; onToggle: (key: string) => void; now?: Date }) {
  if (!items.length) return null;
  const finished = items.filter((i) => done.includes(i.key)).length;
  const all = finished === items.length;
  const reset = nextReset(now).toLocaleDateString(REGION.locale, { month: 'short', day: 'numeric' });
  const list = (
    <ul className="todo-list">
      {items.map((i) => {
        const on = done.includes(i.key);
        return (
          <li key={i.key}>
            <button type="button" role="checkbox" aria-checked={on} className={`todo-check${on ? ' on' : ''}`} onClick={() => onToggle(i.key)} aria-label={`${i.card.name}: ${i.title}`}>
              {on ? '✓' : ''}
            </button>
            <Mini card={i.card} />
            <span className={`todo-text${on ? ' is-done' : ''}`}>
              <b>{i.card.name}</b>
              <span>{i.title}</span>
              <small>{i.due ? dueText(i.due, now) : i.detail}</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <section className="form todo-card" aria-label={`${periodHeading(now)} to-do`}>
      <div className="todo-head">
        <h2 className="h3">{all ? `All set for ${periodHeading(now)}` : `${periodHeading(now)} to-do`}</h2>
        <span className="note">{finished} of {items.length} done</span>
      </div>
      <div className="todo-bar" aria-hidden="true"><i style={{ width: `${(finished / items.length) * 100}%` }} /></div>
      {all ? (
        <details>
          <summary>Show the list</summary>
          {list}
        </details>
      ) : (
        list
      )}
      <p className="note todo-foot">Quarterly items reset {reset}. Ticks are saved only in this browser.</p>
    </section>
  );
}
