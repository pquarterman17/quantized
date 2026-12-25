// Reflectivity fit record: choose its version and build it. A fit that used
// one sample and no expressions writes version 1 exactly as it always did (same
// keys, same order); one that used several samples or an expression writes
// version 2, which carries the workspace model and is skipped by a release that
// only reads version 1.

import { isDomainMix } from "../../../lib/reflWsDomain";
import type { WsModel } from "../../../lib/reflWsModel";
import type { Compiled } from "../reflworkspace/reflWsCompile";
import type { FitDataSettings, Weighting } from "./reflFitData";
import {
  REFL_FIT_RECORD_VERSION,
  REFL_FIT_RECORD_VERSION_REPEAT,
  REFL_FIT_RECORD_VERSION_WS,
  type ReflFitRecord,
  type SavedChannel,
  type SavedCurves,
  type SavedFitResult,
  type SavedParam,
} from "./reflFitRecord";
import type { GradedFitSpec } from "./reflGraded";
import type { RepeatSpec } from "./reflFitRecord";
import type { ModelLayer, Radiation } from "./reflModelTypes";

/** Does this compiled model need the version 2 record? True when a curve is fitted against another
 *  sample, a parameter is set per sample, or a parameter is set by an expression. A plain tie does not. */
export function needsWorkspaceRecord(c: Pick<Compiled, "params" | "channels">): boolean {
  const ownWindow = (ch: Pick<Compiled, "channels">["channels"][number]): boolean => ch.binding.qMin != null || ch.binding.qMax != null;
  return (
    c.channels.some((ch) => ch.stack !== null || ownWindow(ch)) ||
    c.params.some((p) => p.expr !== undefined || /^S[1-8]\./.test(p.name) || p.name === "theta_offset" || p.name === "sample_broadening" || /\.dead_(above|below)$/.test(p.name))
  );
}

export interface RecordParts {
  id: string;
  seq: number;
  fittedAt: string;
  parameters: Compiled["params"];
  /** The channels as bound and described (labels, digest), one per compiled channel. */
  channels: SavedChannel[];
  settings: FitDataSettings;
  weighting: Weighting;
  graded: GradedFitSpec[];
  /** The repeat groups the request named (absent: none); a fit with any is written as version 3. */
  repeats?: RepeatSpec[];
  /** The primary sample's layers (what "apply" and the stack signature read). */
  layers: ModelLayer[];
  radiation: Radiation;
  mixture?: { layers: ModelLayer[]; fraction: number };
  result: SavedFitResult;
  curves: SavedCurves;
  /** The workspace model and the compiled form of it that was sent. */
  workspace: { model: WsModel; compiled: Pick<Compiled, "params" | "channels"> };
}

/** The model as a record keeps it: the scale a fit used is a plain value, whatever file it started from, so the note of
 *  where it came from stays out (a restored scale is the user's: reflWsScaleSeed.ts). */
function storedModel(m: WsModel): WsModel {
  if (!m.globals.scaleSource && !m.globals.offsetSource) return m;
  const { scaleSource: _gone, offsetSource: _off, ...globals } = m.globals;
  return { ...m, globals };
}

export function buildFitRecord(p: RecordParts): ReflFitRecord {
  const graded = p.graded.length ? { graded: p.graded } : {};
  const mixture = p.mixture ? { mixture: p.mixture } : {};
  const repeats = p.repeats?.length ? { repeats: p.repeats } : {};
  // A magnetic domain is only a set of ties to the request: version 1 would reopen it as an ordinary second stack.
  const domain = isDomainMix(p.workspace.model?.mixture);
  if (!p.repeats?.length && !domain && !needsWorkspaceRecord(p.workspace.compiled)) {
    return {
      version: REFL_FIT_RECORD_VERSION,
      id: p.id,
      seq: p.seq,
      fittedAt: p.fittedAt,
      request: {
        parameters: p.parameters.map((r) => ({ name: r.name, value: r.value, vary: r.vary, min: r.min, max: r.max, tie: r.tie })),
        channels: p.channels,
        settings: p.settings,
        weighting: p.weighting,
        ...graded,
      },
      model: { layers: p.layers, radiation: p.radiation, ...mixture },
      result: p.result,
      curves: p.curves,
    };
  }
  return {
    version: p.repeats?.length ? REFL_FIT_RECORD_VERSION_REPEAT : REFL_FIT_RECORD_VERSION_WS,
    id: p.id,
    seq: p.seq,
    fittedAt: p.fittedAt,
    request: {
      parameters: p.parameters as SavedParam[],
      channels: p.channels.map((c, i) => ({ ...c, sample: p.workspace.compiled.channels[i]?.stack ?? "S1" })),
      settings: p.settings,
      weighting: p.weighting,
      ...graded,
      ...repeats,
    },
    model: { layers: p.layers, radiation: p.radiation, ...mixture, ws: storedModel(p.workspace.model) },
    result: p.result,
    curves: p.curves,
  };
}
