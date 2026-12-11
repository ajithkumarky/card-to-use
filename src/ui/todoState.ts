/** Which period to-dos (activate, choose categories) the person has ticked off. Kept in this browser only; Forget me removes it. */
import { regionKey } from '../core/region';
const KEY = regionKey('card-to-use:todo');

export function recallTodo(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string' && k.length < 80).slice(0, 300) : [];
  } catch {
    return [];
  }
}

export function rememberTodo(done: string[]): void {
  try {
    if (done.length) window.localStorage.setItem(KEY, JSON.stringify(done));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: ticks last for this visit.
  }
}

export function forgetTodo(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
