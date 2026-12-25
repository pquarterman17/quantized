// Reflectometry workspace: the one-line forms of the DREAM section's notes. Each keeps the fact that changes how a number
// is read (chains not mixed, an interval a bound limits, the misfit factor) and leaves the explanation to the (?) note
// "refl-dream". Names are the layer names of the model table; the wire name stays in the row's tooltip. Pure.

import type { SavedPosterior } from "../reflectivity/reflPosterior";
import { domainNote } from "./reflWsDomainNotes";
import { friendlyParam, type ResultsContext } from "./reflWsResults";

export type NameContext = Pick<ResultsContext, "layerNames" | "secondLayerNames">;

const nice = (name: string, ctx: NameContext): string => {
  const f = friendlyParam(name, ctx);
  return `${f.prefix}${f.label}`;
};
const nameList = (names: readonly string[], ctx: NameContext): string => names.map((n) => nice(n, ctx)).join(", ");

/** Why the intervals should not be trusted as they stand, in one short line, or null. */
export function shortCaveat(p: Pick<SavedPosterior, "convergence">, ctx: NameContext): string | null {
  const c = p.convergence;
  if (c.stopped !== "completed") return `Sampling stopped early (${c.stopped === "deadline" ? "time limit" : "cancelled"}): intervals are provisional.`;
  if (c.flagged.length) return `R-hat above ${c.rhat_threshold} for ${nameList(c.flagged, ctx)}: chains not mixed.`;
  if (c.unmeasured.length || c.rhat_max == null) return `R-hat not computed${c.unmeasured.length ? `: ${nameList(c.unmeasured, ctx)}` : ""}. Too few draws.`;
  return c.converged ? null : "Not converged: intervals are not trustworthy.";
}

/** The line that says the run's best draw is still far from the data, or null. It stands beside the R-hat verdict,
 *  which says only that the chains agree with each other. */
export function misfitLine(p: Pick<SavedPosterior, "misfit">): string | null {
  const m = p.misfit;
  if (!m) return null;
  if (m.stray != null) return `${Math.round(m.stray * 100)} % of the draws fit far worse than the best one: the medians and intervals can be wrong.`;
  const where = m.channel ? `Channel ${m.channel} is` : "The best fit is";
  return `${where} far from the data within its error bars: χ² ${Number(m.chi2.toPrecision(4))} on ${m.n_points} points (reduced ${Number(m.reduced_chi2.toPrecision(3))}, limit ${Number(m.limit.toPrecision(3))}). These intervals are not the uncertainty of a fitting model.`;
}

/** The misfit factor between the intervals and the least-squares errors, as a chip line. */
export function scaleLine(reducedChi2: number | null | undefined): string {
  const base = "Intervals take dR at its word; least-squares errors scale by the misfit";
  if (reducedChi2 == null || !Number.isFinite(reducedChi2) || reducedChi2 <= 0) return `${base}.`;
  return `${base}, ×${Math.sqrt(reducedChi2).toFixed(2)} here.`;
}

const BOUND = /^the bounds, not the data, limit the 95% interval.* for: (.+)$/;
const LISTED = /^(.*\bfor: )(.+?)(;.*)?$/;

/** A warning of the sampler, shortened and with layer names; one the caveat line already says is dropped (null). */
export function shortWarning(w: string, ctx: NameContext): string | null {
  const domain = domainNote(w);
  if (domain) return domain;
  const bound = BOUND.exec(w);
  if (bound) return `Interval limited by a bound: ${nameList(bound[1].split(", "), ctx)}.`;
  if (w.startsWith("sampling stopped at the") || w.startsWith("the sampler ended after")) return null;
  const listed = LISTED.exec(w);
  if (listed) return `${listed[1]}${nameList(listed[2].split(", "), ctx)}${listed[3] ?? ""}`;
  return w;
}
