// The worksheet's look entries (colours, bold, italic, alignment): one submenu for the right-click menus and the
// toolbar's Look button. Pure builder; the writes are `store/worksheetLooks.ts`. Which target an entry acts on is the
// caller's: a header menu passes its columns, a row menu its rows, the cell menu and the toolbar the selection.

import { LOOK_COLORS, type LookColor, type LookMap, type LookPatch, type LookTarget, ROW_LOOKS, WHOLE, resolveLook } from "../../../lib/cellLooks";
import { editRefusalNotice, isRederived } from "../../../lib/rederived";
import type { Dataset } from "../../../lib/types";
import { setLooks } from "../../../store/worksheetLooks";
import type { ContextMenuItem, Swatch } from "../../overlays/ContextMenu";

const NAMES = Object.keys(LOOK_COLORS) as LookColor[];
const title = (n: string): string => n.replace("light-", "light ").replace(/^./, (c) => c.toUpperCase());

/** Does every cell, column or row of `target` already carry `field` (so the next click removes it)? */
function everyHas(map: LookMap, target: LookTarget, field: "bold" | "italic"): boolean {
  if (target.kind === "cols") return target.cols.length > 0 && target.cols.every((c) => map[c]?.[WHOLE]?.[field] === true);
  if (target.kind === "rows") return target.rows.length > 0 && target.rows.every((r) => map[ROW_LOOKS]?.[r]?.[field] === true);
  const rows = target.rows.slice(0, 200); // a big block is judged on its first rows: the toggle never walks 100,000 cells
  return rows.length > 0 && target.cols.length > 0 && target.cols.every((c) => rows.every((r) => resolveLook(map, r, c)?.[field] === true));
}

/** The "Look" submenu for `target` (empty when there is none). */
export function lookItems(ds: Dataset, target: LookTarget | null, map: LookMap): ContextMenuItem[] {
  if (!target) return [];
  const reason = isRederived(ds) ? editRefusalNotice(ds) : undefined;
  const apply = (patch: LookPatch | null, label?: string) => () => void setLooks(ds.id, target, patch, label);
  const row = (field: "fill" | "color"): Swatch[] =>
    NAMES.filter((n) => field === "fill" || !n.startsWith("light-")).map((n) => ({ key: `${field}-${n}`, title: title(n), css: LOOK_COLORS[n], run: apply({ [field]: n }, field === "fill" ? "fill colour" : "font colour") }));
  const toggle = (field: "bold" | "italic", label: string): ContextMenuItem => {
    const on = everyHas(map, target, field);
    return { label, checked: on, run: apply({ [field]: on ? null : true }, label.toLowerCase()) };
  };
  const body: ContextMenuItem[] = [
    { header: "Fill colour" },
    { swatches: row("fill") },
    { label: "No fill", run: apply({ fill: null }, "fill colour") },
    { header: "Font colour" },
    { swatches: row("color") },
    { label: "Automatic font colour", run: apply({ color: null }, "font colour") },
    { separator: true },
    toggle("bold", "Bold"),
    toggle("italic", "Italic"),
    { label: "Align left", run: apply({ align: "left" }, "alignment") },
    { label: "Align centre", run: apply({ align: "center" }, "alignment") },
    { label: "Align right", run: apply({ align: "right" }, "alignment") },
    { label: "Automatic alignment", run: apply({ align: null }, "alignment") },
    { separator: true },
    { label: "Clear look", title: "Remove the colours, bold, italic and alignment set on exactly this selection", run: apply(null) },
  ];
  return [{ label: "Look", title: reason ?? "Fill and font colour, bold, italic and alignment (display and Excel only)", disabled: reason !== undefined, submenu: body }];
}
