// The parse-and-commit half of `pasteDataFromClipboard` (store/dataIntake.ts),
// moved verbatim behind a dynamic `import()` (bundle diet slice 30,
// plans/BUNDLE_HEADROOM.md). The clipboard read and its refusals stay in the
// action, in the gesture's own task; this runs once the text is in hand.

import { guessImportSettings, parseImportText } from "../lib/api";
import { importPreview } from "../lib/api/importFilters";
import { unguardText } from "../lib/csvCell";
import { openImportWithOptions } from "../lib/importWithOptions";
import { lit } from "../lib/macro";
import { hasNoNumbers, hasNumericCell, indexSingleColumn, pastedColumns } from "../lib/pasteTable";
import { count } from "../lib/plural";
import { isTinyPaste, pasteSummary } from "../lib/pasteSummary";
import type { DataStruct, ImportSettingsWire } from "../lib/types";
import { nextDatasetId } from "./idSeq";
import { useImportSurfaces, type PasteAnswer } from "./importSurfaces";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

// Names successive clipboard pastes "pasted data 1", "pasted data 2", … (gap #47).
let _pasteSeq = 0;

/** Show the preview and wait for Import, Cancel or With options. A newer paste
 *  answers the older question "cancel": only what is on screen can be added. */
async function askPastePreview(table: string, settings: unknown, data: DataStruct, indexed: boolean): Promise<PasteAnswer> {
  // The reader's account of delimiter and header; the preview stands without it.
  const reading = await importPreview(table, settings as ImportSettingsWire, 1).catch(() => null);
  useImportSurfaces.getState().paste?.answer("cancel");
  return new Promise((resolve) => {
    const answer = (a: PasteAnswer): void => {
      useImportSurfaces.setState({ paste: null });
      resolve(a);
    };
    useImportSurfaces.setState({ paste: { ...pasteSummary(data, reading, indexed), answer } });
  });
}

export async function pasteDataRun(clipboard: string, set: SliceSet, get: SliceGet): Promise<void> {
  const refuse = (): void => {
    const msg = "Clipboard has no numeric table";
    get().setStatus(msg, "danger");
    toast(msg, "danger");
  };
  const text = unguardText(clipboard); // the app's own copy marks would-be formulas
  if (!hasNumericCell(text)) return refuse();
  try {
    const indexed = indexSingleColumn(text);
    const table = indexed ?? text;
    const settings = await guessImportSettings(table);
    const data = await parseImportText(table, settings);
    if (hasNoNumbers(data)) return refuse();
    if (!isTinyPaste(text)) {
      get().setStatus("check the pasted data, then Import");
      const answer = await askPastePreview(table, settings, data, indexed !== null);
      if (answer !== "import") {
        get().setStatus("paste cancelled — nothing was added");
        if (answer === "options") openImportWithOptions(new File([text], "pasted data.txt", { type: "text/plain" }));
        return;
      }
    }
    _pasteSeq += 1;
    const id = nextDatasetId();
    const name = `pasted data ${_pasteSeq}`;
    get().addDataset({ id, name, data });
    set({ worksheetId: null }); // the Worksheet tab shows the paste, not a book opened earlier
    get().recordMacro(`Paste ${name}`, `qz.pasteData(${lit(name)})`, {
      kind: "import",
      params: { name },
    });
    const msg = `${name} — ${count(data.time.length, "row")}, ${count(pastedColumns(data, indexed !== null), "column")}${indexed ? " (row number as X)" : ""}`;
    // Worksheet audit #21: the parser's notes (a decimal-comma cell left
    // blank, a column read as text) are part of the outcome — say them,
    // never leave a NaN unexplained.
    const notes = Array.isArray(data.metadata.notes) ? data.metadata.notes.filter((n): n is string => typeof n === "string") : [];
    const full = notes.length ? `${msg}. ${notes.join(" ")}` : msg;
    get().setStatus(full);
    toast(full, notes.length ? "info" : "ok");
  } catch (e) {
    // P3.4 error-quality audit (2026-09-14): a bare `e.message` here is
    // whatever the parser threw ("no delimiter found", or an HTTP status
    // line) — true, but it names neither the operation nor the outcome.
    const msg = `could not create a dataset from the pasted text: ${e instanceof Error ? e.message : "unknown error"} — nothing was added`;
    get().setStatus(msg);
    toast(msg, "danger");
  }
}
