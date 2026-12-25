// The quick-fit commit's FitSpec: only the lazy gadget runner builds one (bundle diet).

import { gadgetCurve } from "./quickfit";
import type { CalcResult, Dataset, FitSpec, OverlayBinding } from "./types";

/** Build a durable fit recipe (audit P1 #3) for a quick-fit gadget commit. The
 *  gadget fits one curve over the ROI -- `curve`, the one the result came
 *  from (else the live `gadgetCurve`: first VISIBLE channel, on its OWN X) --
 *  so the spec records THAT `yKey` + `xKey` (and a `params`/`exitFlag`
 *  snapshot) so a recompute reproduces the same channels rather than
 *  `time`/`values[0]`. Mirrors curvefit's `fitSpecFrom`. */
export function qfitSpec(
  ds: Dataset,
  view: {
    xKey: number | null;
    yKeys: number[] | null;
    seriesOrder: number[] | null;
    hiddenChannels: number[];
  },
  model: string,
  result: CalcResult | null,
  fitted?: OverlayBinding | null,
): FitSpec {
  const curve = fitted ?? gadgetCurve(ds, view);
  // `curve.xKey === null` is the TIME column, not "unknown": never `??` it to the plot's X.
  const spec: FitSpec = { model, xKey: curve ? curve.xKey : view.xKey, yKey: curve ? curve.yKey : 0 };
  const params = result?.params;
  if (Array.isArray(params) && params.every((v) => typeof v === "number")) {
    spec.params = params as number[];
  }
  if (typeof result?.exitFlag === "number") spec.exitFlag = result.exitFlag;
  return spec;
}
