// The export file name of a marginal or ridgeline figure: the plot kind and the data's column names, never a
// title the user typed, with the characters a file name cannot hold taken out (wave 34 U3). A column's trailing
// "(unit)" is not part of its name: "Measured val (a.u.)" is `Measured_val`. The route sanitizes the name again
// (`_safe_name`); this makes the stem readable before it gets there.

/** One name as a file-name part: unit group dropped (kept with `keepUnit`: "Val (kg)" is `Val_kg`, so two columns that
 *  differ only in unit stay apart), accents folded, runs of anything outside `A-Za-z0-9._-` one `_`. */
export function fileSafe(name: string, keepUnit = false): string {
  const base = keepUnit ? name : name.replace(/\s*\([^)]*\)\s*$/, "") || name;
  return base
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "");
}

/** `kind_name_name...` from the kind and the column names (an empty part is left out). */
export const statFileName = (kind: string, ...names: string[]): string => [kind, ...names.map((n) => fileSafe(n)).filter(Boolean)].join("_");

/** The same with each name's unit kept, for a figure whose name must tell two units apart (the ridgeline). */
export const statFileNameWithUnit = (kind: string, ...names: string[]): string => [kind, ...names.map((n) => fileSafe(n, true)).filter(Boolean)].join("_");
