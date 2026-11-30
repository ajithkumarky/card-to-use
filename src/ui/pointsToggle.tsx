import { useId, useState } from 'react';
import type { PointMode } from '../core/types';
import { POINT_MODES, POINT_LABEL, POINT_HELP } from './format';

/** The point-value choice as a short segmented control with a "?" that explains it in one sentence. */
export function PointsToggle({ mode, onMode }: { mode: PointMode; onMode: (m: PointMode) => void }) {
  const [help, setHelp] = useState(false);
  const labelId = useId();
  const helpId = useId();
  return (
    <div className="modebar pts-toggle">
      <span id={labelId}>Show rewards as</span>
      <div className="seg" role="group" aria-labelledby={labelId}>
        {POINT_MODES.map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => onMode(m)}>
            {POINT_LABEL[m]}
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
