// Relaxation fits, the pure half: the parameter rows, the Arrhenius plot and
// the result as a Library dataset. No React, no store, no fetch.

import type { RelaxationModel, RelaxationResponse } from "../../../lib/api/seriesAnalysis";
import type { PlotPayload } from "../../../lib/plotdata";
import type { DataStruct } from "../../../lib/types";
import { xyPayload } from "../seriesshared/xyPayload";

const show = (v: number | null | undefined, digits = 5) => (v == null ? "—" : String(Number(v.toPrecision(digits))));
const pm = (v: number | null | undefined, se: number | null | undefined) =>
  `${show(v)} ± ${se == null ? "—" : se.toPrecision(2)}`;

/** Why the temperature column cannot be read as kelvin, or null. */
export function temperatureRefusal(unit: string): string | null {
  return /°\s*[CF]|^deg\s*[CF]$|celsius|fahrenheit/i.test(unit.trim())
    ? `The temperature column is in ${unit}; these laws need kelvin. Convert it first.`
    : null;
}

export interface ParamRow {
  name: string;
  arrhenius: string;
  vft: string;
}

export function paramRows(r: RelaxationResponse, tauUnit: string): ParamRow[] {
  const a = r.arrhenius;
  const v = r.vft;
  const both = (name: string, f: (m: RelaxationModel) => string): ParamRow => ({ name, arrhenius: f(a), vft: f(v) });
  return [
    both(tauUnit ? `τ₀ (${tauUnit})` : "τ₀", (m) => pm(m.tau0, m.tau0_se)),
    both("Eₐ (eV)", (m) => pm(m.Ea_eV, m.Ea_eV_se)),
    { name: "T₀ (K)", arrhenius: "0 (fixed)", vft: pm(v.T0, v.T0_se) },
    both("R² of ln τ", (m) => show(m.R2)),
    both("AIC", (m) => show(m.AIC)),
    both("BIC", (m) => show(m.BIC)),
  ];
}

/** ln τ against 1000/T: the data as points, the two laws as lines. */
export function arrheniusPlot(t: readonly number[], tau: readonly number[], r: RelaxationResponse): PlotPayload {
  const ln = (values: readonly (number | null)[]) => values.map((v) => (v != null && v > 0 ? Math.log(v) : null));
  return xyPayload(
    t.map((v) => 1000 / v),
    [
      { label: "data", values: ln(tau), kind: "points" },
      { label: "Arrhenius", values: ln(r.arrhenius.tau_fit) },
      { label: "VFT", values: ln(r.vft.tau_fit) },
    ],
    "1000 / T (1/K)", "", "",
  );
}

export function relaxationStruct(
  t: readonly number[],
  tau: readonly number[],
  r: RelaxationResponse,
  units: { tau: string },
  provenance: Record<string, unknown>,
): DataStruct {
  const at = (m: RelaxationModel, i: number) => m.tau_fit[i] ?? Number.NaN;
  const strip = ({ tau_fit: _fit, ...rest }: RelaxationModel) => rest;
  const order = t.map((_, i) => i).sort((a, b) => t[a]! - t[b]!);
  return {
    time: order.map((i) => t[i]!),
    values: order.map((i) => [tau[i]!, at(r.arrhenius, i), at(r.vft, i)]),
    labels: ["τ", "τ Arrhenius", "τ VFT"],
    units: [units.tau, units.tau, units.tau],
    metadata: {
      source: "relaxation",
      x_column_name: "Temperature",
      x_column_unit: "K",
      relaxation: {
        ...provenance, preferred: r.preferred, deltaAIC: r.deltaAIC, deltaBIC: r.deltaBIC,
        arrhenius: strip(r.arrhenius), vft: strip(r.vft),
      },
    },
  };
}
