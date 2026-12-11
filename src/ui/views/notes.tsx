import { ratesStamp } from '../../core/catalog';
import { REGION } from '../../core/region';

/** When the catalog was last compared with the issuers' pages. Every screen that shows rates carries this. */
export function RatesChecked() {
  return <p className="note rates-checked">{ratesStamp}</p>;
}

/** `dated` is false where the same date is already shown higher up the page. */
export function StackNote({ dated = true }: { dated?: boolean }) {
  return (
    <p className="note stack-note" style={{ marginTop: 24 }}>
      {dated && `${ratesStamp}. `}Benefits like travel credits, lounge access and insurance aren’t counted in the {REGION.id === 'in' ? 'rupee' : REGION.id === 'uk' ? 'pound' : 'dollar'} figures.
    </p>
  );
}
