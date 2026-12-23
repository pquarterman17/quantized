// The box beside a fit parameter's number: ticked, the fit may move the value; unticked, the fit leaves it alone. A real checkbox
// (Space toggles it, Tab visits it in reading order), small and quiet but with a 24 px target, named "Fit Nickel thickness". It
// changes nothing but fitted or fixed: how a value is shared between data sets, its limits and its number stay as they are.
// A mixed state (some of a value's group values fitted, some not) is the box's own "indeterminate". A value a constraint sets is
// neither: `TiedMark` stands in, with the formula on hover.

import { useEffect, useRef } from "react";

export function FitBox({ label, checked, mixed = false, onToggle, tip, className = "qzk-ws-fit" }: { label: string; checked: boolean; mixed?: boolean; onToggle: () => void; tip?: string; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className={className}
      checked={checked}
      aria-label={`Fit ${label}`}
      data-tip={tip ?? "Fit"}
      data-tip-desc={mixed ? "Some of its values are fitted, some are fixed. Tick to fit them all." : checked ? "The fit moves this value. Untick to keep it fixed." : "Fixed: the fit leaves this value alone. Tick to fit it."}
      onChange={onToggle}
    />
  );
}

export default function FitToggle({ label, vary, onToggle, className = "qzk-ws-fit" }: { label: string; vary: boolean; onToggle: () => void; className?: string }) {
  return <FitBox label={label} checked={vary} onToggle={onToggle} className={className} />;
}

/** A value a constraint sets: a small "=", not a box, since the fit neither moves nor holds it. The formula is on hover. */
export function TiedMark({ label, expr, derived = false }: { label: string; expr: string; derived?: boolean }) {
  return (
    <span className="qzk-ws-tie" role="img" aria-label={`${label} tied to ${expr}`} data-tip={`Set by ${expr}`} data-tip-desc={derived ? "A magnetic domain follows the first stack." : "A constraint sets it. Change it under Constraints."}>
      <span className="qzk-ws-tie-mark" aria-hidden="true">=</span>
    </span>
  );
}
