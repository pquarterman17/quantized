// The export file name of a marginal or ridgeline figure: the plot kind and the data's column names, never a
// title the user typed, with the characters a file name cannot hold taken out (wave 34 U3). A column's trailing
// "(unit)" is not part of its name: "Measured val (a.u.)" is `Measured_val`. The route sanitizes the name again
// (`_safe_name`); this makes the stem readable before it gets there.

/** One name as a file-name part: unit group dropped, accents folded, runs of anything outside `A-Za-z0-9._-` one `_`. */
export function fileSafe(name: string): string {
  const base = name.replace(/\s*\([^)]*\)\s*$/, "") || name;
  return base
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "");
}

/** `kind_name_name...` from the kind and the column names (an empty part is left out). */
export const statFileName = (kind: string, ...names: string[]): string => [kind, ...names.map(fileSafe).filter(Boolean)].join("_");
