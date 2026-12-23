// The waterfall's Y stagger as the canvas draws it, loaded lazily (Stage/useWaterfallPlan) with the measurement rule it needs
// (lib/measurementSlots.ts): curve k is lifted by the step of its SLOT, so the cross sections of one measurement share a step. The step is the
// same fraction of the same span as before (`waterfallStep`); only the multiplier moves from "k-th curve" to "k-th measurement". The export wire
// asks the same `channelSlots`, so screen and file cannot disagree. Pure.

import type uPlot from "uplot";

import { channelSlots } from "./measurementSlots";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";
import { waterfallApplies, waterfallStep } from "./waterfallOffset";

export interface WaterfallPlan {
  /** The slot of each plotted curve. */
  slots: number[];
  /** The Y stagger of a fetched payload (what `composeDisplayPayload` runs first). */
  stagger: (payload: PlotPayload) => PlotPayload;
}

/** `payload` with value column `s` lifted by `slots[s - 1] * step`; the payload itself with no step, or one curve, or a slot list that does not
 *  fit its columns. `yShift` records each column's lift for the cursor read-out. */
export function staggerBySlot(payload: PlotPayload, fraction: number, slots: readonly number[]): PlotPayload {
  if (!waterfallApplies(fraction) || payload.data.length <= 2) return payload;
  const cols = payload.data as unknown as (number | null)[][];
  const step = waterfallStep(cols.slice(1), fraction);
  const at = (s: number): number => (slots.length === cols.length - 1 ? slots[s - 1] : s - 1);
  const data = cols.map((col, s) => (s === 0 ? col : col.map((v) => (v == null ? v : v + at(s) * step))));
  return { ...payload, data: data as unknown as uPlot.AlignedData, yShift: cols.map((_, s) => (s && at(s) * step)) };
}

export function waterfallPlan(data: DataStruct, plotted: readonly number[], fraction: number): WaterfallPlan {
  const slots = channelSlots(data, plotted);
  return { slots, stagger: (payload) => staggerBySlot(payload, fraction, slots) };
}
