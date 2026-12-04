// A saved fit's recalculation mode (plan item 61, W56): its own `FitSpec.recalc` when set, else the project's mode, which is what
// an older file's fits always followed. ONE control, one vocabulary (Automatic, When asked, Never): "Never" is also what freezes a fit,
// so there is no second "freeze" for fits (Freeze data on an output result copies a worksheet; it does not lock a fit).

import type { RecalcMode } from "./recalc";
import type { Dataset } from "./types";

export const fitRecalcMode = (datasets: readonly Dataset[], id: string, project: RecalcMode): RecalcMode =>
  datasets.find((d) => d.id === id)?.fitSpec?.recalc ?? project;
