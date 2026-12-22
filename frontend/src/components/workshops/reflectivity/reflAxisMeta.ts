// The X axis name of a reflectivity output sheet (model curve, SLD profile, band): without
// x_column_name the sheet's plot titles its X "x" with no unit.

import { DEPTH_NAME } from "../../../lib/reflDepth";

/** Q (Å⁻¹) of a reflectivity curve or band. */
export const Q_AXIS = { x_column_name: "Q", x_column_long: "Q", x_column_unit: "Å⁻¹" } as const;
/** The name of one SLD profile in a legend or a dataset name: its spin state and, in a mixture of two
 *  stacks, the stack with its share of the area. `many`: more than one profile, so they must be told apart. */
export function sldTag(p: { spin: "+" | "-" | "+-" | "-+" | null; stack?: string }, index: number, many: boolean): string {
  const parts = [p.spin, p.stack].filter((x): x is string => !!x);
  return parts.length ? ` (${parts.join(", ")})` : many ? ` (${index + 1})` : "";
}
/** The distance from the substrate surface (Å) of an SLD profile or band: the app's one depth convention (lib/reflDepth.ts). */
export const DEPTH_AXIS = { x_column_name: DEPTH_NAME, x_column_long: DEPTH_NAME, x_column_unit: "Å" } as const;
