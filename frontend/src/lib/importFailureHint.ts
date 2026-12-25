// An import batch's one-line summary and the "what next" a failed import's
// status/toast appends (store/importDatasets.ts; moved here with the summary
// when that module reached its .ts ceiling).
//
// The Import with options is the second front door for a TEXT file the auto-detect
// path could not read (#40) — it guesses delimiters and headers over the
// file's text. It cannot read a binary container, so pointing a broken Origin
// project (or an Origin window/template, an Excel/HDF5 file, …) at it was bad
// advice (audit 2026-11: a corrupt .opju said "try the Import with options"). Those
// failures carry their own, format-specific advice in the server's message.

import { connectionHint } from "./connectionHint"; // import-free module: the store and toasts use it too
import { plural } from "./plural";
import { PALETTE_SHORTCUT } from "../store/commands";
import { formatShortcut, isMacPlatform } from "./shortcutFormat";

export { connectionHint, withConnectionHint } from "./connectionHint";

/** Binary containers the wizard cannot read, by lower-cased extension. */
const BINARY_EXTS: ReadonlySet<string> = new Set([
  // Origin projects, windows, templates, packages
  ".opj", ".opju", ".ogw", ".ogwu", ".ogg", ".oggu", ".ogm", ".ogmu",
  ".otw", ".otwu", ".otm", ".otmu", ".otp", ".otpu", ".opx",
  // other binary containers with their own parsers
  ".xlsx", ".xls", ".h5", ".hdf5", ".nxs", ".nc", ".brml", ".raw", ".spc", ".opus",
  ".mat", ".ibw", ".curves", ".nid", ".3ds", ".gsi", ".axz", ".jpk", ".jpk-force", ".jpk-force-map", ".jpk-qi-data", ".jpk-qi-image", ".png", ".tif", ".tiff", ".jpg", ".jpeg", ".zip",
]);

/** Whether the Import with options can help with a failed import of `name`: a
 *  text-like file whose failure reached a parser (not a down server / stale
 *  token, and not a binary container). */
export function wizardCanRead(name: string, message = ""): boolean {
  const kind = failureKind(message, name);
  return (kind === "unrecognised" || kind === "parse") && !saysWhatToDo(name, message);
}

/** Whether the server's own message is the advice to show: a binary container, or a
 *  file it knows and sends elsewhere (io/registry_hints.py; tests/test_registry_hints_ui.py). */
export const saysWhatToDo = (name: string, message: string): boolean => {
  const dot = name.lastIndexOf(".");
  return BINARY_EXTS.has(dot >= 0 ? name.slice(dot).toLowerCase() : "") || message.includes("FermiViewer");
};

/** What kind of failure an error message describes: only the last two reached
 *  a parser, so only those are the file's content and worth the wizard. */
export type FailureKind = "server" | "missing" | "denied" | "servererror" | "unrecognised" | "parse";
export function failureKind(error: string, name = ""): FailureKind {
  // The batch error is "<file name>: <message>": classify the message only, or a
  // file called "permission_slip.dat" would read as a permission failure.
  const message = name && error.startsWith(`${name}: `) ? error.slice(name.length + 2) : error;
  if (connectionHint(message)) return "server";
  if (/\b(file|path|directory)\b[^:]{0,40}\bnot found|no such file|enoent|\b(http|status)[ :]*404\b|404 not found/i.test(message)) return "missing";
  if (/permission denied|eacces|\b(http|status)[ :]*403\b|403 forbidden|access is denied/i.test(message)) return "denied";
  if (/internal server error|\bhttp 5\d\d\b|\b5\d\d (error|server)/i.test(message)) return "servererror";
  return /no parser registered/i.test(message) ? "unrecognised" : "parse";
}

/** The hint for a failed import of `name`: the wizard for a text-like file,
 *  nothing for a binary container (its error already says what to do).
 *  Soak-test fix: a failure that never reached a parser is not the file's
 *  fault, so `message` (the error text) is checked first — a server that is
 *  down (`fetch` rejected) or a stale token (a relaunched `qz` mints a new
 *  one, so every call is 401) gets its real cause and remedy, never the
 *  wizard, which would fail the same way. */
export function importFailureHint(name: string, message = "", isMac: boolean = isMacPlatform()): string {
  const cause = connectionHint(message);
  if (cause) return cause;
  return !wizardCanRead(name, message) ? "" : ` — try the Import with options (${formatShortcut(PALETTE_SHORTCUT, isMac)} → Import with options…)`;
}

/** The batch summary for the status line: short, what to do, and no parser
 *  text. The notification holds each reason and goes away; Notifications keeps it. */
export function importSummary(added: number, total: number, lastError: string, lastFailed: string, failedCount = 1): string {
  if (!lastError) return `imported ${added} file${plural(added)}`;
  const landed = added > 0 ? `Imported ${added} of ${total}; ` : "";
  const what = failedCount > 1 ? `${failedCount} files` : lastFailed;
  const kind = failureKind(lastError, lastFailed);
  const gone = kind === "missing" ? " — file not found" : kind === "denied" ? " — permission denied" : "";
  const next = (failedCount === 1 && (gone || importFailureHint(lastFailed, lastError))) || " — see View ▸ Notifications";
  return `${landed}${added > 0 ? "import failed" : "Import failed"}: ${what}${next}`;
}
