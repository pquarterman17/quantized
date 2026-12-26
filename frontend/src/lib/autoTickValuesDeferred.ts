// The half of `./autoTickValues` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./autoTickValues` re-exports it, so importers name that module.

import type uPlot from "uplot";
import { factors } from "./autoTickValues";

/** Whether axis `idx` of `u` draws a ×10ⁿ factor now (set by its `values` call, which uPlot runs before it measures the axis). */
export const hasAutoFactor = (u: uPlot, idx: number): boolean => factors.get(u)?.has(idx) === true;
