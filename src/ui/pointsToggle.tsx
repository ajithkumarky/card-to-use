import { useId, useState } from 'react';
import type { PointMode } from '../core/types';
import { POINT_HELP } from './format';

/** The one Points | Cash choice, in the top header on every page. The older "both" choice reads as Points. */
export function ModeToggle({ mode, onMode }: { mode: PointMode; onMode: (m: PointMode) => void }) {
  const [help, setHelp] = useState(false);
  const helpId = useId();
  const choices: [PointMode, string][] = [['best', 'Points'], ['cash', 'Cash']];
  return (
    <div className="hdr-mode">
      <div className="seg" role="group" aria-label="Value points as">
        {choices.map(([m, text]) => (
          <button key={m} type="button" aria-pressed={mode === m || (m === 'best' && mode === 'both')} onClick={() => onMode(m)}>
            {text}
          </button>
        ))}
      </div>
      <button type="button" className="seg-help" aria-expanded={help} aria-controls={helpId} aria-label="What's the difference?" title={POINT_HELP} onClick={() => setHelp(!help)}>
        ?
      </button>
      {help && (
        <p id={helpId} className="hdr-tip" role="note">
          {POINT_HELP}
        </p>
      )}
    </div>
  );
}
