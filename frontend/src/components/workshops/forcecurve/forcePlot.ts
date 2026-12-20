// Plot payloads for the force-curve window (pure): the result (force against
// separation, or deflection against Z when those are not available) and the
// raw curve with its baseline, so every step can be checked by eye.

import type { ForceResult } from "../../../lib/api/forceCurve";
import type { PlotPayload } from "../../../lib/plotdata";
import type { RefLine } from "../../../lib/types";

type Col = (number | null)[];

/** Branches laid end to end on one X column; each branch's Y is null on the other's rows. */
function stacked(res: ForceResult, x: (b: ForceResult["branches"][number]) => number[] | null, y: (b: ForceResult["branches"][number]) => number[] | null): { xs: number[]; ys: Col[]; names: string[] } {
  const xs: number[] = [];
  const picked = res.branches.flatMap((b) => { const bx = x(b); const by = y(b); return bx && by ? [{ b, bx, by }] : []; });
  const ys: Col[] = picked.map(() => []);
  picked.forEach((p, k) => {
    p.bx.forEach((v, i) => {
      xs.push(v);
      ys.forEach((col, j) => col.push(j === k ? p.by[i]! : null));
    });
  });
  return { xs, ys, names: picked.map((p) => p.b.name) };
}

const title = (n: string): string => n[0]!.toUpperCase() + n.slice(1);

export interface ForcePlot { payload: PlotPayload; refLines: RefLine[]; what: string }

/** Force against separation (approach and retract named, baseline as zero, contact at zero). */
export function resultPlot(res: ForceResult): ForcePlot {
  const sep = res.branches.every((b) => b.separation);
  const force = res.branches.every((b) => b.force);
  const xs = (b: ForceResult["branches"][number]): number[] | null => (sep ? b.separation : b.z);
  const ys = (b: ForceResult["branches"][number]): number[] | null => (force ? b.force : b.deflection.map((u, i) => u - b.baseline[i]!));
  const s = stacked(res, xs, ys);
  const yUnit = force ? "nN" : res.unit;
  const refLines: RefLine[] = [{ id: "force-zero", axis: "y", value: 0 }];
  if (sep) refLines.push({ id: "force-contact", axis: "x", value: 0 });
  return {
    payload: {
      data: [s.xs, ...s.ys] as PlotPayload["data"],
      series: s.names.map((n) => ({ label: title(n), unit: yUnit })),
      xLabel: sep ? "Tip-sample separation" : "Z",
      xUnit: "nm",
      yTitle: force ? "Force (nN)" : `Deflection (${res.unit})`,
    },
    refLines,
    what: sep && force ? "force against separation" : "deflection against Z",
  };
}

/** The curve as measured (Z, deflection) with each branch's baseline line and window ends. */
export function rawPlot(res: ForceResult): ForcePlot {
  const cols: { name: string; kind: string; y: number[] }[] = [];
  for (const b of res.branches) {
    cols.push({ name: title(b.name), kind: "data", y: b.deflection });
    cols.push({ name: `${title(b.name)} baseline`, kind: "base", y: b.baseline });
  }
  const xs: number[] = [];
  const out: Col[] = cols.map(() => []);
  res.branches.forEach((b, bi) => {
    b.z.forEach((z, i) => {
      xs.push(z);
      cols.forEach((c, k) => out[k]!.push(Math.floor(k / 2) === bi ? c.y[i]! : null));
    });
  });
  const refLines: RefLine[] = res.branches.flatMap((b) => (b.baseline_z ? [
    { id: `bl-${b.name}-0`, axis: "x" as const, value: b.baseline_z[0] },
    { id: `bl-${b.name}-1`, axis: "x" as const, value: b.baseline_z[1] },
  ] : []));
  const z0 = res.quantities["contact_point"]?.value;
  if (typeof z0 === "number") refLines.push({ id: "raw-contact", axis: "x", value: z0 });
  return {
    payload: {
      data: [xs, ...out] as PlotPayload["data"],
      series: cols.map((c) => ({ label: c.name, unit: res.unit, ...(c.kind === "base" ? { overlay: true, fit: true } : {}) })),
      xLabel: "Z", xUnit: "nm", yTitle: "Deflection",
    },
    refLines,
    what: "deflection against Z as measured",
  };
}
