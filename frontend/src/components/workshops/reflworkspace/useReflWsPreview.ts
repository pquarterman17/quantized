// Reflectometry workspace: what the plots show before any fit. The bound data
// and, where it can be computed from the simulate route, the model curve and
// SLD profile. A curve the route cannot describe (a spin channel, another
// sample, a graded layer, a model with problems) shows its data alone.

import { useEffect, useRef, useState } from "react";

import { reflSimulate, reflSldProfile } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import type { WsModel } from "../../../lib/reflWsModel";
import type { FitDataSettings, Weighting } from "../reflectivity/reflFitData";
import { prepareRunChannels } from "../reflectivity/reflFitRunPrep";
import type { Compiled } from "./reflWsCompile";
import type { QGrid } from "./reflWsSimulate";
import { plainRepeats } from "./reflWsRepeatCompile";
import type { WsCurve, WsPlotInput } from "./reflWsPlots";

const N_POINTS = 1200;

/** Linear interpolation of `ys` (on the increasing grid `xs`) at `x`; null outside the grid or on a gap. */
export function interp(xs: readonly number[], ys: readonly (number | null)[], x: number): number | null {
  let lo = 0;
  let hi = xs.length - 1;
  if (hi < 1 || x < xs[0] || x > xs[hi]) return null;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const a = ys[lo];
  const b = ys[hi];
  if (a == null || b == null) return null;
  const t = xs[hi] === xs[lo] ? 0 : (x - xs[lo]) / (xs[hi] - xs[lo]);
  return a + t * (b - a);
}

export function useReflWsPreview(args: {
  model: WsModel | null;
  compiled: Compiled | null;
  settings: FitDataSettings;
  weighting: Weighting;
  datasets: Dataset[];
  resolve: (id: string) => Promise<Dataset | undefined>;
  /** With no data bound, the model alone is drawn on this grid. */
  grid: QGrid;
}): WsPlotInput | null {
  const { model, compiled, settings, weighting, datasets, resolve, grid } = args;
  const [out, setOut] = useState<WsPlotInput | null>(null);
  const live = useRef({ datasets, resolve });
  live.current = { datasets, resolve };
  const key = model && compiled ? JSON.stringify([model.data, model.globals, settings, weighting, compiled.layers, compiled.params, compiled.repeats, compiled.problems, model.data.length === 0 ? grid : null]) : "";

  useEffect(() => {
    if (!model || !compiled) {
      setOut(null);
      return;
    }
    let cancelled = false;
    const noData = model.data.length === 0;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (noData) {
            // No data yet: the model's own curve and SLD profile, so the plots are never empty.
            if (compiled.problems.length > 0 || compiled.graded.length > 0 || grid.qMax <= grid.qMin) return void setOut(null);
            const repeats = plainRepeats(model);
            const sim = await reflSimulate({ layers: compiled.layers, ...(repeats.length ? { repeats } : {}), q_min: grid.qMin, q_max: grid.qMax, n_points: grid.nPoints, scale: model.globals.scale.value, background: model.globals.background.value, resolution: grid.resolution > 0 ? grid.resolution : null });
            const prof = await reflSldProfile({ layers: compiled.layers, ...(repeats.length ? { repeats } : {}) });
            if (cancelled) return;
            setOut({ curves: [{ label: "Model", spin: null, set: "S1", q: sim.q, r: [], dr: null, model: sim.r }], weighting, rBands: [], sldBands: [], sld: [{ set: "S1", spin: null, z: prof.z, sld: prof.sld }], preview: true });
            return;
          }
          const { datasets: ds, resolve: res } = live.current;
          const prepared = await prepareRunChannels(model.data.map((d) => d.channel), ds, res, settings, weighting);
          const sim = compiled.problems.length === 0 && !compiled.graded.length;
          const repeats = plainRepeats(model);
          const first = prepared.built.flatMap((b) => b.channel.q);
          const simOut = sim && first.length ? await reflSimulate({
            layers: compiled.layers,
            ...(repeats.length ? { repeats } : {}),
            q_min: Math.min(...first),
            q_max: Math.max(...first),
            n_points: N_POINTS,
            scale: model.globals.scale.value,
            background: model.globals.background.value,
            resolution: settings.resolution || null,
          }) : null;
          const profile = sim ? await reflSldProfile({ layers: compiled.layers, ...(repeats.length ? { repeats } : {}) }) : null;
          if (cancelled) return;
          const curves: WsCurve[] = prepared.built.map((b, i) => {
            const d = model.data[i];
            const q = b.channel.q;
            const plain = d.channel.spin === "none" && d.sample === "S1" && simOut !== null;
            const spin = d.channel.spin === "none" ? null : d.channel.spin;
            const saved = prepared.saved[i];
            return {
              label: `${saved.datasetName} · ${saved.rLabel || "R"}${spin ? ` (${spin})` : ""}`,
              spin,
              set: d.sample,
              q,
              r: b.channel.r,
              dr: b.channel.dr ?? null,
              model: q.map((x) => (plain && simOut ? interp(simOut.q, simOut.r, x) : null)),
            };
          });
          setOut({
            curves,
            weighting,
            preview: true,
            rBands: [],
            sldBands: [],
            sld: profile ? [{ set: "S1", spin: null, z: profile.z, sld: profile.sld }] : [],
          });
        } catch {
          if (!cancelled) setOut(null);
        }
      })();
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the content of every input
  }, [key]);
  return out;
}
