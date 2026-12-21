// Reflectometry workspace: the outcome of "try several starting points". How many starts reached the
// best fit, and every other distinct minimum with its chi-squared difference, flagged when the data
// cannot tell it from the best.

import type { ReflMultistart } from "../../../lib/api/reflectivity";
import { formatNum } from "../reflectivity/reflFitModel";

export default function MultistartList({ multistart: m, weighted }: { multistart: ReflMultistart; weighted: boolean }) {
  const rivals = m.solutions.filter((s, i) => i > 0 && s.equivalent);
  return (
    <div data-testid="refl-fit-multistart" className="qzk-wsp-note qzk-wsr-multi">
      <span>
        {m.best_hits} of {m.completed} starting points reached the best fit
        {m.completed < m.starts ? ` (${m.starts} requested)` : ""}; {m.solutions.length} distinct minim{m.solutions.length === 1 ? "um" : "a"} found.
      </span>
      {m.ambiguous && (
        <span role="note" className="qzk-wsr-flag">
          The data allow {rivals.length + 1} different solutions about equally well (Δ{weighted ? "χ²" : "fit"} within {formatNum(m.equivalent_delta)}): the first is only the lowest, not proven better.
        </span>
      )}
      {m.solutions.length > 1 && (
        <ul aria-label="solutions found">
          {m.solutions.slice(0, 6).map((s, i) => (
            <li key={i} className={s.equivalent && i > 0 ? "qzk-wsr-flag" : undefined}>
              <span className="qzk-wsr-num">
                {i === 0 ? "best" : `Δχ² +${formatNum(s.delta_chi2)}`} · reduced {formatNum(s.reduced)} · {s.hits}×
              </span>
              {" — "}
              {Object.entries(s.parameters).map(([k, v]) => `${k} ${formatNum(v)}`).join(", ")}
              {i > 0 && (s.equivalent ? " (fits about as well)" : " (clearly worse)")}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
