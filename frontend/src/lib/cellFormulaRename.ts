// Renaming a worksheet and the cell formulas that read it by name (`Other!A3`, `'My sheet'!A3`). THE RULE for a name:
//   - a sheet reference reads the ONE worksheet that carries the name. With two of one name it reads neither: `#REF`, and a
//     formula that names it is refused when typed;
//   - renaming a worksheet rewrites the name in every cell formula that reads it, in the same undo step as the rename, and
//     writes it with quotes when the new name needs them (`'My sheet'!A3`);
//   - a rename is REFUSED when it would make a name read by a formula ambiguous (another worksheet already has the new name), or
//     when the new name cannot be written in a reference (it holds a quote mark);
//   - when the old name was already shared by two worksheets the readers were already `#REF` and stay as written: the user
//     resolves it by renaming one.

import { CELL_FORMULAS_KEY } from "./rowSidecars";
import { type CellFormulas, scanRefs, sheetPrefix } from "./cellFormulaRefs";
import type { Dataset } from "./types";

const formulasOf = (d: Dataset): CellFormulas | undefined => d.data?.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;

/** Does any cell formula of any worksheet read the sheet name `name`? */
export function nameIsRead(datasets: readonly Dataset[], name: string): boolean {
  return datasets.some((d) => Object.values(formulasOf(d) ?? {}).some((rows) => Object.values(rows).some((t) => typeof t === "string" && scanRefs(t.slice(1)).some((r) => r.sheet === name))));
}

/** Why worksheet `id` may not take `newName` as far as cell formulas are concerned, or null. */
export function cellRenameRefusal(datasets: readonly Dataset[], id: string, newName: string): string | null {
  const me = datasets.find((d) => d.id === id);
  if (!me || me.name === newName) return null;
  const readOld = datasets.filter((d) => d.name === me.name).length === 1 && nameIsRead(datasets, me.name);
  if (datasets.some((d) => d.id !== id && d.name === newName) && (readOld || nameIsRead(datasets, newName)))
    return `Can't rename to "${newName}": another worksheet has that name and a cell formula reads it, so a reference to it would be ambiguous. Rename the other worksheet first.`;
  if (readOld && /'/.test(newName)) return `Can't rename to ${newName}: cell formulas read this worksheet by name, and a name with a ' cannot be written in a reference.`;
  return null;
}

/** `datasets` with the cell formulas that read worksheet `id` (then called `oldName`) rewritten to `newName`; `datasets` already holds the new name. */
export function renameInCells(datasets: readonly Dataset[], id: string, oldName: string, newName: string): { datasets: Dataset[]; changed: string[] } {
  const changed: string[] = [];
  if (oldName === newName || datasets.some((d) => d.id !== id && d.name === oldName)) return { datasets: datasets as Dataset[], changed }; // ambiguous before: left as written
  const out = datasets.map((d) => {
    const cf = formulasOf(d);
    if (!cf) return d;
    let any = false;
    const next: CellFormulas = {};
    for (const [c, rows] of Object.entries(cf)) {
      next[c] = {};
      for (const [r, text] of Object.entries(rows)) {
        const body = text.slice(1);
        let out = "";
        let at = 0;
        for (const ref of scanRefs(body)) {
          if (ref.sheet !== oldName) continue;
          const bang = body.indexOf("!", ref.start + (body[ref.start] === "'" ? oldName.length + 2 : 0));
          out += body.slice(at, ref.start) + sheetPrefix(newName) + body.slice(bang + 1, ref.end);
          at = ref.end;
        }
        next[c][r] = out === "" && at === 0 ? text : "=" + out + body.slice(at);
        if (next[c][r] !== text) any = true;
      }
    }
    if (!any) return d;
    changed.push(d.id);
    const errors = d.cellFormulaErrors && Object.fromEntries(Object.entries(d.cellFormulaErrors).map(([k, v]) => [k, v.replace(` from ${oldName}!`, ` from ${newName}!`)])); // a reason names the sheet it came from
    return { ...d, data: { ...d.data, metadata: { ...d.data.metadata, [CELL_FORMULAS_KEY]: next } }, ...(errors ? { cellFormulaErrors: errors } : {}) };
  });
  return { datasets: changed.length ? out : (datasets as Dataset[]), changed };
}
