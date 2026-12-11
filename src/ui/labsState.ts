import { regionKey } from '../core/region';
/**
 * TapRight Labs: an opt-in switch for preview features. The switch and the credits a person ticks on the Keep or cancel tab
 * are saved in this browser only, under their own key, so the default experience is untouched until someone turns Labs on.
 * Forget me removes them.
 */
export interface LabsState {
  on: boolean;
  /** Credits the person says they use in full, as "cardId:creditId". */
  credits: string[];
}

export const LABS_KEY = regionKey('card-to-use:labs');

export function recallLabs(): LabsState {
  try {
    const raw = window.localStorage.getItem(LABS_KEY);
    if (!raw) return { on: false, credits: [] };
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object') return { on: false, credits: [] };
    const o = v as Record<string, unknown>;
    const credits = Array.isArray(o.credits) ? o.credits.filter((c): c is string => typeof c === 'string' && c.length < 100).slice(0, 200) : [];
    return { on: o.on === true, credits };
  } catch {
    return { on: false, credits: [] };
  }
}

export function rememberLabs(s: LabsState): void {
  try {
    if (!s.on && !s.credits.length) window.localStorage.removeItem(LABS_KEY);
    else window.localStorage.setItem(LABS_KEY, JSON.stringify(s));
  } catch {
    // Storage is blocked: the switch lasts for this visit.
  }
}

export function forgetLabs(): void {
  try {
    window.localStorage.removeItem(LABS_KEY);
  } catch {
    // Nothing to clear.
  }
}
