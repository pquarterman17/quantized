// The free/fixed mark after a fit parameter's number: a filled dot is free (the fit may move it), a hollow dot is fixed.
// It looks about 9 px but its button is 20 px wide and tall. It is a real button: aria-pressed, a name that says the state
// ("... fitted" / "... fixed", the names the tests and specs use) and a tooltip with the state and what a click does.
// The state is carried by the fill, never by colour alone. A value a constraint sets is neither: `TiedMark` stands in.

export default function FitToggle({ label, vary, onToggle, className = "qzk-ws-dot" }: { label: string; vary: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      aria-pressed={vary}
      aria-label={`${label} ${vary ? "fitted" : "fixed"}`}
      data-tip={vary ? "Free: the fit moves it. Click to fix it." : "Fixed: the fit leaves it. Click to let the fit move it."}
      onClick={onToggle}
    >
      <span className="qzk-ws-dot-mark" aria-hidden="true" />
    </button>
  );
}

/** A value a constraint sets: a diamond, not a dot, since the fit neither moves nor holds it. */
export function TiedMark({ label, expr, derived = false }: { label: string; expr: string; derived?: boolean }) {
  return (
    <span className="qzk-ws-tie" role="img" aria-label={`${label} tied to ${expr}`} data-tip={`Tied: set by ${expr}. ${derived ? "A magnetic domain follows the first stack." : "Change it under Constraints."}`}>
      <span className="qzk-ws-tie-mark" aria-hidden="true" />
    </span>
  );
}
