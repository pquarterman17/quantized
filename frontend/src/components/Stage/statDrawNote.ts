// The status-line note a settled Stat draw carries, in one place (it was an inline chain in `useStatStage`).

import { marginalBelowNote } from "../../lib/statMarginalBelow";
import { paretoLeftOutNote, paretoTallyNote } from "./statParetoDraw";
import type { StatDrawData } from "./statRender";

export function drawNote(d: StatDrawData): string | null {
  if (d.mode === "pareto") return [paretoLeftOutNote(d), paretoTallyNote(d)].filter(Boolean).join(" · ") || null;
  if (d.mode === "marginal") return marginalBelowNote(d.wire);
  if (d.mode === "cdf" && d.wire.local) return "backend unavailable — CDF computed locally (a fitted CDF needs the server)";
  return null;
}
