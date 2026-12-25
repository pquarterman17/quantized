// A failed import is reported in ONE card (plan 6.4): what was wrong with which
// file, and the answer buttons that apply to it. This module holds the plain-
// language headline, what goes on the card and what each button does; the card
// itself is components/overlays/import/ImportProblemsCard.tsx.
//
// "Import with options…" and "Try as text" are offered only for a text-like file
// that reached a parser (`wizardCanRead`): a binary container's own error
// already carries format-specific advice, so it gets Skip and Details only.
// Nothing here imports a file unasked, and "Try as text" refuses anything that
// is not a table of numbers (UX-011).

import { type ImportProblem, problemKey, useImportSurfaces } from "../store/importSurfaces";
import { useApp } from "../store/useApp";
import { clipboardHere } from "./focusedDoc";
import { connectionHint, failureKind, saysWhatToDo, wizardCanRead } from "./importFailureHint";
import { openImportWithOptions } from "./importWithOptions";

/** Plain-language headline: what happened to which file, no parser jargon. */
export function importFailureHeadline(name: string, technical: string): string {
  switch (failureKind(technical, name)) {
    case "server": return `Couldn't import ${name}${connectionHint(technical)}.`;
    case "missing": return `Couldn't open ${name} — it wasn't found (moved or deleted?).`;
    case "denied": return `Couldn't open ${name} — permission was denied.`;
    case "servererror": return `Couldn't import ${name} — the qz server hit an error (see Details).`;
    case "unrecognised": return `Couldn't read ${name} — the format wasn't recognised.`;
    default:
      // A binary container's own message is the format-specific advice: keep it visible.
      return saysWhatToDo(name, technical)
        ? `Couldn't read ${name} — ${technical.replace(`${name}: `, "").replace(`'${name}': `, "")}`
        : `Couldn't read ${name} — ${parseReason(technical)}.`;
  }
}

/** The backend's parse failure in plain words (UX audit 8 #7): the reasons a
 *  text file most often fails get named in the headline, not behind Details. */
function parseReason(technical: string): string {
  if (/file empty or only comments|\bfile is empty\b/i.test(technical)) return "the file is empty";
  if (/no data rows: the file holds only a header/i.test(technical)) return "it has a header but no data rows";
  // Ambiguous by definition: '1,500' may be 1.5 or 1500, so the headline must
  // not assert either reading (a wrong "Comma" scales the data 1000x).
  if (/could be a decimal or a thousands separator/i.test(technical)) {
    return "its commas could be decimals or thousands separators — pick the decimal separator under Import with options";
  }
  return "the file couldn't be parsed";
}

export interface ImportFailure {
  item: unknown;
  name: string;
  technical: string;
}

/** Put a batch's failures on the card (one row per file) and in Notifications. */
export function reportImportFailures(failures: ImportFailure[], batch: { added: number; total: number }): void {
  const rows: ImportProblem[] = failures.map((f) => ({
    key: problemKey(f.item),
    name: f.name,
    headline: importFailureHeadline(f.name, f.technical),
    technical: f.technical,
    ...(f.item instanceof File ? { file: f.item } : {}),
  }));
  useImportSurfaces.setState((s) => ({
    problems: [...s.problems.filter((p) => !rows.some((r) => r.key === p.key)), ...rows],
    landed: batch.total > 1 ? `Imported ${batch.added} of ${batch.total} files.` : "",
  }));
  // The card stays until answered; View ▸ Notifications keeps the reasons after it.
  void import("../store/hintLog").then(({ useHintLog }) => {
    for (const r of rows) useHintLog.getState().record({ source: "toast", tone: "danger", text: r.headline, actions: [] });
  }).catch(() => undefined); // the card itself already shows the reasons; only the log copy is lost
}

export const skipImportProblem = (key: string): void =>
  useImportSurfaces.setState((s) => ({ problems: s.problems.filter((p) => p.key !== key) }));

export const skipAllImportProblems = (): void => useImportSurfaces.setState({ problems: [], landed: "" });

export const canReadAsText = (p: ImportProblem): boolean => wizardCanRead(p.name, p.technical);

export function copyImportDetails(): void {
  const text = useImportSurfaces.getState().problems.map((p) => p.technical).join("\n");
  // navigator directly: importing lib/clipboard here re-homed its TSV code into the eager chunk.
  void (clipboardHere()?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
    () => useApp.getState().setStatus("copied import details"),
    () => useApp.getState().setStatus("couldn't copy — the clipboard is unavailable"),
  );
}

/** The sheet on this file; a desktop path asks for the file first. */
export const importProblemWithOptions = (p: ImportProblem): void => openImportWithOptions(p.file);
