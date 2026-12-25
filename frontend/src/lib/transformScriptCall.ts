// The exported script's call for one recorded `transform` step (lib/pipeline.ts).

import { stepNeedsXUnit } from "./signalXUnit";
import { resampleScriptParams, sigopScriptParams } from "./transformScriptParams";

/** The transform's call, from params validated by the app's OWN replay
 *  validators (what a replay would send), or why it is not reproduced. */
export function transformCall(p: Record<string, unknown>, py: (value: unknown) => string): string | { unmapped: string } {
  try {
    // A recorded range, or an X unit the step's numbers depend on: the API call that checks and applies them.
    if ((p.op === "sigop" || (p.op === "resample" && p.mode !== "match")) && (p.fitRange != null || (p.xUnit !== undefined && stepNeedsXUnit(p)))) {
      if (p.op === "sigop") sigopScriptParams(p); else resampleScriptParams(p);
      if ((p.fitRange as { rowIds?: unknown } | null | undefined)?.rowIds) return { unmapped: "it ran on rows picked by hand, which belong to the recording worksheet" };
      const { input: _i, inputIsTarget: _t, outputs: _o, ...step } = p;
      return `qz.replay_transform(data, ${py(step)})`;
    }
    if (p.op === "sigop") {
      const s = sigopScriptParams(p);
      return `qz.run_signal_op(data, ${py(s.method)}, ${py(s.channels)}, ${py(s.args)}).data`;
    }
    if (p.op === "resample" && p.mode !== "match") {
      const r = resampleScriptParams(p);
      const grid = r.mode === "n_points" ? `, n_points=${py(r.nPoints)}` : r.mode === "step" ? `, step=${py(r.step)}` : `, start=${py(r.start)}, stop=${py(r.stop)}, step=${py(r.step)}`;
      return `qz.resample(data, mode=${py(r.mode)}${grid}, method=${py(r.method)}, out_of_range=${py(r.outOfRange)}, unsorted=${py(r.sortUnsorted ? "sort" : "refuse")}).data`;
    }
  } catch (e) {
    return { unmapped: `its recorded settings are invalid (${e instanceof Error ? e.message : "error"})` };
  }
  const what = p.op === "resample" ? "a resample onto another dataset's x" : `the ${String(p.op ?? "transform")} transform`;
  return { unmapped: `${what} has no quantized.api equivalent` };
}
