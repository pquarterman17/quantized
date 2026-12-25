// Reflectometry workspace: the ONE status chip of a fit and the messages its
// click opens. Pure: no React, no store.
//
// States: idle (nothing fitted), running, good / poor (the verdict of
// calc/refl_fit_verdict.py), not converged (the optimiser gave up), stale (the
// result no longer matches the model or data), and, for a saved fit, starting
// values / other values (the table does not hold its result: no verdict). Running beats everything, stale
// beats the verdict (an out-of-date verdict is not a verdict), and a fit whose
// optimiser failed is "not converged" whatever its residuals say.

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import { fitStatus, type Tone } from "../reflectivity/reflFitStatus";
import { DOMAIN_NOTE_TOPIC, domainNote } from "./reflWsDomainNotes";
import { friendlyParam, type ResultsContext } from "./reflWsResults";
import type { WsTableValues } from "./reflWsTableState";

export type WsFitState = "blocked" | "idle" | "running" | "good" | "poor" | "not-converged" | "stale" | "start-values" | "other-values";

export interface WsStatusInput {
  running: boolean;
  /** The fit on show, or null. */
  result: Pick<ReflFitResult, "success" | "message" | "verdict" | "warnings" | "strategy" | "multistart"> | null;
  /** The fit's model, bindings, settings or data changed since it ran. */
  stale: boolean;
  /** A saved fit is on show and the table does not hold its fitted values (reflWsTableState). */
  table?: WsTableValues | null;
  error: string | null;
  /** Why the model cannot be run as it stands (a compile problem); shown while there is no fit on show. */
  blocked?: string | null;
  /** The layer names of the model shown: a parameter in a server sentence is then written by its layer ("Nickel roughness"). */
  names?: Pick<ResultsContext, "layerNames" | "secondLayerNames" | "samples">;
}

export interface WsStatusChip {
  state: WsFitState;
  label: string;
  tone: Tone;
  /** One sentence for the tooltip. */
  title: string;
}

const CHIP: Record<WsFitState, Omit<WsStatusChip, "state">> = {
  blocked: { label: "Cannot run", tone: "warn", title: "The model cannot be fitted as it stands. Click for the reason." },
  idle: { label: "Not run", tone: "muted", title: "No fit yet. Run the fit to see how well the model describes the data." },
  running: { label: "Running", tone: "muted", title: "The fit is running." },
  good: { label: "Good fit", tone: "ok", title: "The model describes the data within its uncertainties." },
  poor: { label: "Poor fit", tone: "danger", title: "The model does not describe the data." },
  "not-converged": { label: "Not converged", tone: "warn", title: "The optimiser stopped without settling on a minimum." },
  stale: { label: "Out of date", tone: "warn", title: "The model or data changed since this fit ran." },
  "start-values": { label: "Starting values", tone: "muted", title: "The table holds the values this fit started from, not its result. Run the fit, or apply the saved fit to the model." },
  "other-values": { label: "Not fitted", tone: "muted", title: "The table does not hold this saved fit's values, so its verdict is not shown. Run the fit, or apply the saved fit to the model." },
};

export function wsFitState(inp: WsStatusInput): WsFitState {
  if (inp.running) return "running";
  if (!inp.result) return inp.blocked ? "blocked" : "idle";
  if (inp.stale) return "stale";
  if (inp.table) return inp.table === "start" ? "start-values" : "other-values";
  if (!inp.result.success) return "not-converged";
  return inp.result.verdict?.status === "poor" ? "poor" : "good";
}

export function wsStatusChip(inp: WsStatusInput): WsStatusChip {
  const state = wsFitState(inp);
  const chip = { state, ...CHIP[state] };
  // A converged fit nobody judged (log weighting, or a record from before the verdict) is not called good.
  if (state === "good" && inp.result?.verdict?.status !== "good") {
    return { ...chip, label: "Converged", tone: "muted", title: "The optimiser stopped normally; the fit was not judged against the data's uncertainties." };
  }
  return chip;
}

export interface WsMessage {
  tone: Tone;
  text: string;
  /** The server's full sentence, when `text` is its short form (shown as the tooltip). */
  full?: string;
  /** The help page a (?) beside the message opens. */
  topic?: string;
}

// A parameter's wire name inside a sentence: L3.roughness, S2.L1.sld, B.L1.thickness, L2.knot0.sld, mix.fraction.
const WIRE_NAME = /\b(?:(?:S[1-8]|B)\.)?L\d+\.[A-Za-z_]+\d*(?:\.[A-Za-z_]+\d*)?|\b(?:B\.)?repeat\d+\.(?:thickness_drift|roughness_drift|top_roughness)\b|\bmix\.(?:fraction|moment_scale|moment_angle)\b/g;

/** One mechanism for every server sentence that lists parameters: each wire name becomes the layer name the model table
 *  shows. The sentence the server wrote stays whole as the tooltip (`full`). */
export function nameParameters(m: WsMessage, names: WsStatusInput["names"]): WsMessage {
  if (!names) return m;
  const text = m.text.replace(WIRE_NAME, (wire) => {
    const f = friendlyParam(wire, names);
    return `${f.prefix}${f.label}`;
  });
  return text === m.text ? m : { ...m, text, full: m.full ?? m.text };
}

/** What the chip's click lists, most important first. */
export function wsMessages(inp: WsStatusInput): WsMessage[] {
  // A compile problem is ours, already in the names the user typed, and may tell them to WRITE a wire name: left as it is.
  return rawMessages(inp).map((m) => (m.text === inp.blocked ? m : nameParameters(m, inp.names)));
}

function rawMessages(inp: WsStatusInput): WsMessage[] {
  const out: WsMessage[] = [];
  if (inp.error) out.push({ tone: "danger", text: inp.error });
  if (inp.blocked && !inp.result) out.push({ tone: "warn", text: inp.blocked });
  if (inp.stale && inp.result) out.push({ tone: "warn", text: "The model, bindings, settings or data changed since this fit ran. Run it again to refresh it." });
  const r = inp.result;
  if (!r) return out;
  if (inp.table && !inp.stale) out.push({ tone: "warn", text: `${CHIP[wsFitState(inp)].title} What follows is about the saved fit.` });
  const status = fitStatus(r);
  out.push(status.quality, status.optimiser);
  if (status.advice) out.push({ tone: "warn", text: `${status.advice} Turn on several starting points.` });
  if (r.strategy) out.push({ tone: "muted", text: r.strategy.message });
  if (r.multistart) out.push({ tone: "muted", text: `Tried ${r.multistart.completed} of ${r.multistart.starts} starting points.` });
  for (const w of r.warnings) {
    const short = domainNote(w);
    out.push(short ? { tone: "warn", text: short, full: w, topic: DOMAIN_NOTE_TOPIC } : { tone: "warn", text: w });
  }
  return out;
}
