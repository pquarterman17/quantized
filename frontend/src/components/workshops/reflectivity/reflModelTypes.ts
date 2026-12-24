// The layer model's row and the radiation: the two types every part of the reflectivity code shares
// (parameter names, saved fits, the stack seed, the workspace), and the name a row has when nobody named it.

import type { GradedProfile } from "./reflGraded";

export type Radiation = "xray" | "neutron";

/** One editable layer row: a material (by preset name) + geometry. SLD is
 *  derived from the preset and the selected radiation at simulate time. */
export interface ModelLayer {
  name?: string; // the row's name in the workspace, kept only when it is not the one `defaultLayerName` gives
  preset: string; // preset name; "" = manual SLD
  thickness: number; // Å (ignored for incident medium + substrate)
  roughness: number; // Å
  sld: number; // manual SLD (Å⁻²), used only when preset === ""
  isld?: number; // manual absorption (Å⁻², POSITIVE = absorption), preset === "" only; default 0
  msld?: number; // magnetic SLD (Å⁻²), read only by polarised-neutron fits; default 0
  mangle?: number; // in-plane magnetisation angle (degrees from the guide field), spin-flip fits; default 0 = collinear
  sldPending?: boolean; // film-stack seed: SLD could not be computed (blank, flagged; blocks simulate/fit)
  sldProbe?: Radiation; // film-stack seed: the radiation the seeded manual SLD was computed for
  fitRoughness?: boolean; // film-stack seed: roughness is a placeholder, vary it in a fit by default
  graded?: GradedProfile; // film only: a spline SLD(z) profile instead of a slab (knots fit as L{i}.knot{j}.sld)
}

/** The name of row `i` of `n` when none is stored: its material, else its place in the stack. */
export function defaultLayerName(preset: string, i: number, n: number): string {
  return preset || (i === 0 ? "Ambient" : i === n - 1 ? "Substrate" : `Layer ${i}`);
}
