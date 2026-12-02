// The Stat Stage Pareto's two opt-in colours: the bars' fill and the cumulative line (the same colour input and
// "back to the default" button the ridgeline's per-ridge colours use). Absent = the theme's series colours, so a
// Pareto nobody recoloured draws exactly as before; the export sends the same hex (`statParetoDraw`).

import { resolveToHex } from "../../lib/color";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import { seriesColor } from "../../lib/uplotOpts";
import type { StatStageState } from "./useStatStageTypes";

const FALLBACK = ["#8b5cf6", "#ef4444"];

const FIELDS = [
  { key: "paretoBarColor", name: "bar colour", series: 0 },
  { key: "paretoLineColor", name: "line colour", series: 1 },
] as const;

export default function StatParetoColors({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  return (
    <>
      {FIELDS.map(({ key, name, series }) => {
        const custom = e[key as keyof Dist2Extra] as string | undefined;
        const set = (hex: string | undefined) => st.setDist2Extra({ [key]: hex });
        return (
          <span key={key} style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 11 }}>
            <input
              type="color" aria-label={`Pareto ${name}`} title={`${name}${custom ? "" : " (theme colour)"}`}
              value={custom ?? resolveToHex(seriesColor(series)) ?? FALLBACK[series]}
              onChange={(ev) => set(ev.target.value)}
            />
            {custom && (
              <button type="button" aria-label={`Pareto ${name}: back to the theme colour`} title="Back to the theme colour" onClick={() => set(undefined)} style={{ fontSize: 10 }}>
                ×
              </button>
            )}
          </span>
        );
      })}
    </>
  );
}
