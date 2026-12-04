// A box's quartile rule and whisker rule (`lib/boxRule`) in the Stat Stage's box controls: where the quartiles sit, where the
// whiskers end, and which data count as outliers. Both are opt-in: the default is linear quartiles and 1.5 x IQR whiskers, and a
// rule that differs is said under the plot and in the exported caption (`statErrorNote`). One `setMarks` patch per change.
import { type BoxQuantile, type BoxRule, cleanBoxRule, ruleCoefficient } from "../../lib/boxRule";
import type { StatMarks } from "../../lib/plotviewSanitize";
import { Select } from "../primitives";

const QUARTILES: { value: BoxQuantile; label: string }[] = [
  { value: "linear", label: "linear (default)" },
  { value: "avg", label: "Origin's (averaged ranks)" },
  { value: "nearest", label: "nearest rank" },
  { value: "edf", label: "empirical distribution" },
  { value: "weibull", label: "weighted (n+1)p" },
  { value: "np", label: "weighted np" },
];
const WHISKERS = [
  { value: "iqr", label: "IQR × coefficient" },
  { value: "range", label: "min to max" },
  { value: "pct:5:95", label: "5th to 95th percentile" },
  { value: "pct:10:90", label: "10th to 90th percentile" },
  { value: "pct:1:99", label: "1st to 99th percentile" },
  { value: "sd", label: "mean ± SD" },
  { value: "se", label: "mean ± SE" },
  { value: "none", label: "none" },
];
const BOXES = [
  { value: "25:75", label: "25th to 75th (quartiles)" },
  { value: "10:90", label: "10th to 90th percentile" },
  { value: "5:95", label: "5th to 95th percentile" },
  { value: "1:99", label: "1st to 99th percentile" },
  { value: "40:60", label: "40th to 60th percentile" },
];
const COEFFICIENTS = [0.5, 1, 1.5, 2, 2.5, 3];
const HINT = "Quartiles and whiskers of the box. The default (linear quartiles, 1.5 x IQR) is what every plot has always drawn.";

const boxValue = (r: BoxRule | undefined): string => `${r?.boxLo ?? 25}:${r?.boxHi ?? 75}`;
const whiskerValue = (r: BoxRule | undefined): string =>
  r?.whisker === "pct" ? `pct:${r.lo ?? 5}:${r.hi ?? 95}` : (r?.whisker ?? "iqr");

export default function StatBoxRuleControls({ rule, setMarks }: { rule: BoxRule | undefined; setMarks: (patch: StatMarks, label?: string) => void }) {
  const k = ruleCoefficient(rule);
  const put = (next: BoxRule) => setMarks({ boxRule: cleanBoxRule(next) }, "set box quartiles and whiskers");
  const coefficients = [...new Set([...COEFFICIENTS, ...(k === null ? [] : [k])])].sort((a, b) => a - b);
  return (
    <>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }} title={HINT}>
        quartiles
        <Select aria-label="box quartile rule" options={QUARTILES} value={rule?.quantile ?? "linear"} onChange={(e) => put({ ...rule, quantile: e.target.value as BoxQuantile })} />
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }} title="The box edges, as percentiles: the box, the IQR the whiskers are measured from and the outliers follow them. The line inside stays the median.">
        box
        <Select
          aria-label="box edges"
          options={BOXES.some((o) => o.value === boxValue(rule)) ? BOXES : [...BOXES, { value: boxValue(rule), label: `${boxValue(rule).replace(":", " to ")} percentile` }]}
          value={boxValue(rule)}
          onChange={(e) => {
            const [lo, hi] = e.target.value.split(":").map(Number);
            put({ ...rule, boxLo: lo, boxHi: hi });
          }}
        />
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }} title={HINT}>
        whiskers
        <Select
          aria-label="box whisker rule"
          options={WHISKERS}
          value={whiskerValue(rule)}
          onChange={(e) => {
            const [kind, lo, hi] = e.target.value.split(":");
            put({ quantile: rule?.quantile, boxLo: rule?.boxLo, boxHi: rule?.boxHi, whisker: kind as BoxRule["whisker"], ...(kind === "pct" ? { lo: Number(lo), hi: Number(hi) } : {}) });
          }}
        />
      </label>
      {k !== null && (
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }} title="Whisker coefficient: IQR x k, or the k in mean ± k SD / k SE">
          ×
          <Select aria-label="whisker coefficient" options={coefficients.map((c) => ({ value: String(c), label: String(c) }))} value={String(k)} onChange={(e) => put({ ...rule, k: Number(e.target.value) })} />
        </label>
      )}
    </>
  );
}
