// The "Short name…" menu entry (lib/workbookContextActions.ts), loaded on the click: ask, then set (store/bookNames.ts).

import { askParams } from "../overlays/ParamDialog";
import { setBookShortName } from "../../store/bookNames";
import { shortNameOf, suggestShortName } from "../../lib/bookShortName";
import type { WorkbookNode } from "../../lib/workbooks";

/** The "Short name…" menu entry: ask (the current short name, else a valid free one made from the long name), then set it. */
export async function askShortName(wb: WorkbookNode, workbooks: readonly WorkbookNode[]): Promise<void> {
  const p = await askParams("Short name", [{
    key: "short", label: "Short name", type: "text", default: shortNameOf(wb) ?? suggestShortName(wb.name, workbooks, wb.id),
    hint: "letters, digits and underscore; unique in the project; the long name is the one the Library shows",
  }], { confirmLabel: "Set" });
  if (p) setBookShortName(wb.id, String(p.short));
}
