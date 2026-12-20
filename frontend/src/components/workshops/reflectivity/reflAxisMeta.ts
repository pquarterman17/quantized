// The X axis name of a reflectivity output sheet (model curve, SLD profile, band): without
// x_column_name the sheet's plot titles its X "x" with no unit.

/** Q (Å⁻¹) of a reflectivity curve or band. */
export const Q_AXIS = { x_column_name: "Q", x_column_long: "Q", x_column_unit: "Å⁻¹" } as const;
/** Depth z (Å) of an SLD profile or band. */
export const DEPTH_AXIS = { x_column_name: "Depth", x_column_long: "Depth", x_column_unit: "Å" } as const;
