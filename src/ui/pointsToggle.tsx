import { useId, useState } from 'react';
import type { PointMode } from '../core/types';
import { POINT_HELP } from './format';

/** Points value or cash back. The app's older "both" choice reads as points value, which already shows the cash figure beside it. */
const CHOICES: [PointMode, string][] = [['best', 'Points value'], ['cash', 'Cash back']];

/** The point-value choice as a short segmented control with a "?" that explains it in one sentence. */
export function PointsToggle({ mode, onMode }: { mode: PointMode; onMode: (m: PointMode) => void }) {
  const [help, setHelp] = useState(false);
  const labelId = useId();
  const helpId = useId();
  return (
    <div className="modebar pts-toggle">
      <span id={labelId}>Show</span>
      <div className="seg" role="group" aria-labelledby={labelId}>
        {CHOICES.map(([m, text]) => (
          <button key={m} type="button" aria-pressed={mode === m || (m === 'best' && mode === 'both')} onClick={() => onMode(m)}>
            {text}
          </button>
        ))}
      </div>
      <button type="button" className="seg-help" aria-expanded={help} aria-controls={helpId} aria-label="What's the difference?" title={POINT_HELP} onClick={() => setHelp(!help)}>
        ?
      </button>
      {help && (
        <p id={helpId} className="note seg-tip">
          {POINT_HELP}
        </p>
      )}
    </div>
  );
}
