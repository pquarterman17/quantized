// Set a workbook's short name (lib/bookShortName.ts): ONE undo step, refused with the reason in the status line when it is not a valid,
// free identifier. An empty text clears it (an Origin book falls back to its Origin short name). LAZY, like store/sheetActions.ts.

import { shortNameProblem } from "../lib/bookShortName";
import { useApp } from "./useApp";

export function setBookShortName(id: string, text: string): boolean {
  const s = useApp.getState();
  const wb = s.workbooks.find((w) => w.id === id);
  if (!wb) return false;
  const next = text.trim();
  if (next === (wb.shortName ?? "")) return true;
  if (next) {
    const why = shortNameProblem(next, s.workbooks, id);
    if (why) { s.setStatus(`short name not changed: ${why}`, "warn"); return false; }
  }
  s.recordHistory("set short name");
  useApp.setState({
    workbooks: s.workbooks.map((w) => {
      if (w.id !== id) return w;
      const { shortName: _old, ...rest } = w;
      return next ? { ...rest, shortName: next } : rest;
    }),
  });
  return true;
}
