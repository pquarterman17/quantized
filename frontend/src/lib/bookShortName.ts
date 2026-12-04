// A workbook's two names (plan item 61, W35). The LONG name is `WorkbookNode.name`, today's name: free text, shown in the Library and in
// titles. The SHORT name is an identifier (a letter or underscore, then letters, digits and underscores, at most 31 characters), unique
// in the project, case-insensitively, the way an Origin book's short name is. It is `WorkbookNode.shortName` when the user set one;
// an Origin book without one has its Origin short name (`originBook`) as its short name, filled by the importer.
//
// WHO USES WHICH (checked by grep, written in the PR body): Library rows, window titles, the Combine dialog, the named-ranges manager and the
// "subset" source label show the LONG name. Formulas (`sheet("Name", A)`), named ranges, figure bindings, linked curves and analysis results
// address a WORKSHEET (a dataset) by id, never a book, so renaming either name changes none of them. The Origin project writer names the
// Origin book by the SHORT name and gives the long name as its long name.

import type { WorkbookNode } from "./workbooks";

const SHORT = /^[A-Za-z_][A-Za-z0-9_]{0,30}$/;

/** The short name `wb` answers to: the one set, else an Origin book's own, else none. */
export const shortNameOf = (wb: Pick<WorkbookNode, "shortName" | "originBook">): string | undefined => wb.shortName || wb.originBook || undefined;

/** Why `text` cannot be `id`'s short name, or null. */
export function shortNameProblem(text: string, workbooks: readonly WorkbookNode[], id: string): string | null {
  if (!SHORT.test(text)) return "a short name starts with a letter or underscore and holds only letters, digits and underscores (at most 31)";
  const clash = workbooks.find((w) => w.id !== id && shortNameOf(w)?.toLowerCase() === text.toLowerCase());
  return clash ? `"${text}" is already the short name of "${clash.name}"` : null;
}

/** A valid, free short name made from a long name ("Tc series 3" -> "Tc_series_3"). */
export function suggestShortName(longName: string, workbooks: readonly WorkbookNode[], id: string): string {
  const base = (longName.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "_$1") || "Book").slice(0, 27);
  if (!shortNameProblem(base, workbooks, id)) return base;
  for (let i = 2; ; i++) if (!shortNameProblem(`${base}${i}`, workbooks, id)) return `${base}${i}`;
}

/** Incoming workbooks (an appended project, a pasted copy) lose a short name that is taken, so the project's names stay unique. */
export function dropClashingShortNames(existing: readonly WorkbookNode[], incoming: readonly WorkbookNode[]): WorkbookNode[] {
  const taken = new Set(existing.map((w) => shortNameOf(w)?.toLowerCase()).filter(Boolean));
  return incoming.map((w) => {
    if (!w.shortName) return w;
    const key = w.shortName.toLowerCase();
    if (taken.has(key)) { const { shortName: _drop, ...rest } = w; return rest; }
    taken.add(key);
    return w;
  });
}
