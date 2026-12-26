// Import with options (ORIGIN_GAP_PLAN #40) — state hook. Reads a picked file's text
// client-side (never uploaded until Import), asks the backend to guess starting
// settings, then re-previews (debounced) on every settings edit — delimiter,
// header/units/data-start lines, and per-column name/unit/role. "Import" parses
// the full text and lands the result via addDataset, matching the filename.
// "Save as filter…" persists the current settings server-side (io.import_filters)
// so a returning file of the same shape imports with zero dialogs; the filter
// picker at the top re-applies one of those saved settings to re-preview.

import { readFileNames } from "../../../lib/readFileNames";
import { useEffect, useMemo, useRef, useState } from "react";
import { dropImportProblem } from "../../../store/importSurfaces";

import type { ErrorBinding } from "../../../lib/errorRoles";
import { rememberImport, withRememberedImport } from "../../../lib/importWizardMemory";
import { withTimeFormat } from "../../../lib/importTimeFormats";
import type { ImportTimeFormat } from "../../../lib/importTypes";
import { importGuess, importParse, importPreview, listImportFilters, saveImportFilter, deleteImportFilter } from "../../../lib/api/importFilters";
import {
  confirmedErrorBindings,
  resolveImportFilter,
  withColumnName,
  withColumnUnit,
  withRole,
  xRoleConflictMessage,
  type WizardErrorRow,
} from "../../../lib/importwizard";
import type {
  ImportColumnRole,
  ImportErrorBindingProblem,
  ImportFilterWire,
  ImportErrorBindingWire,
  ImportPreviewColumn,
  ImportPreviewResponse,
  ImportSettingsWire,
} from "../../../lib/types";
import { notifyParserNotes, parserNotes } from "../../../store/importNotes";
import { projectGuard } from "../../../store/projectGuard";
import { toast } from "../../../store/toasts";
import { nextDatasetId, useApp } from "../../../store/useApp";
import { applyImportCodes } from "../../../lib/missingCodes";
import "../../../store/missingSweep"; // registers the gate's sweep (store/missingGate.ts)
import { useImportErrorBindings } from "./useImportErrorBindings";

const PREVIEW_ROWS = 30;
const DEBOUNCE_MS = 300;

export interface ImportWizardState {
  file: File | null;
  /** The picked file's text: the raw-lines view renders from it when the
   *  preview request fails (UX audit 8 #7). */
  text: string;
  settings: ImportSettingsWire | null;
  preview: ImportPreviewResponse | null;
  filters: ImportFilterWire[];
  filtersBusy: boolean;
  filterApplying: boolean;
  busy: boolean; // guess/preview round-trip in flight
  importing: boolean;
  error: string | null;
  imported: boolean; // one-shot success flag (view shows a done state)
  /** P1.6 item 2: one row per `error`-role column, editable target/axis/side. */
  errorRows: WizardErrorRow[];
  /** P1-5 DEFECT 1: null unless more than one column is currently marked
   *  `x` -- non-null names the conflicting columns and BLOCKS `doImport`
   *  (parse_import only ever keeps the first x column, silently dropping
   *  every other one). The view disables Import and shows this message
   *  while it's set. */
  xConflict: string | null;
  categoricalBlocked: boolean;
  /** Raw file column indices whose oversized categorical level table the user
   *  accepted for THIS import (never persisted — see the state comment). */
  acceptedCategorical: number[];
  acceptLargeCategorical: (index: number) => void;
  unacceptLargeCategorical: (index: number) => void;
  pickFile: (f: File) => Promise<void>;
  patchSettings: (patch: Partial<ImportSettingsWire>) => void;
  setColumnRole: (index: number, role: ImportColumnRole) => void;
  setColumnName: (index: number, name: string) => void;
  setColumnUnit: (index: number, unit: string) => void;
  /** A time-only column's format (Excel's per-column data format), adjusting its role to match. */
  setTimeFormat: (index: number, format: ImportTimeFormat) => void;
  setErrorTarget: (channel: number, target: number | null) => void;
  setErrorAxis: (channel: number, axis: "x" | "y") => void;
  setErrorSide: (channel: number, side: ErrorBinding["side"]) => void;
  applyErrorSuggestion: (binding: ImportErrorBindingWire) => void;
  removeRejectedErrorBinding: (problem: ImportErrorBindingProblem) => void;
  applyFilter: (name: string) => Promise<void>;
  saveAsFilter: (name: string, glob: string) => Promise<void>;
  removeFilter: (name: string) => Promise<void>;
  /** The Missing-value code field ("-9999, NA"): applied to every value column on import. */
  missingText: string;
  setMissingText: (v: string) => void;
  doImport: () => Promise<void>;
  reset: () => void;
}

export function useImportWizard(): ImportWizardState {
  const addDataset = useApp((s) => s.addDataset);
  const pushRecent = useApp((s) => s.pushRecent);
  const setStatus = useApp((s) => s.setStatus);
  const [missingText, setMissingText] = useState("");
  // Every async result is keyed by the pick that asked for it (audit D4): a result that lands after the user
  // picked another file belongs to a file that is no longer shown, and is dropped. `settled`: the pick whose
  // text AND settings are both in state, so a preview never pairs one file's text with another's settings.
  const pickSeq = useRef(0);
  const settled = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState<string>("");
  const [settings, setSettings] = useState<ImportSettingsWire | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  // Optimistic per-column overlay: name/role edits update this immediately so
  // a second edit made before the debounced re-preview round-trips composes
  // on top of the FIRST edit instead of a stale server snapshot (`preview`
  // only refreshes every DEBOUNCE_MS). Resynced to the server truth whenever
  // a fresh preview lands (columns is `[]` until a preview response arrives).
  const [columns, setColumns] = useState<ImportPreviewColumn[]>([]);
  const [filters, setFilters] = useState<ImportFilterWire[]>([]);
  const [filtersBusy, setFiltersBusy] = useState(false);
  const [filterApplying, setFilterApplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState(false);

  // Error bindings (rows + the reconciled `error_bindings` array) live in their
  // own hook — see useImportErrorBindings.ts.
  const {
    errorRows,
    setErrorTarget,
    setErrorAxis,
    setErrorSide,
    applyErrorSuggestion,
    removeRejectedErrorBinding,
    setAllowSuggestions: setAllowErrorSuggestions,
    resetErrorEdits,
    resetErrorRows,
  } = useImportErrorBindings({
    columns,
    setColumns,
    settings,
    setSettings,
    patchSettings,
    preview,
  });

  // Raw file column indices whose oversized `categorical` level table the
  // user has explicitly accepted. Deliberately NOT part of `settings`:
  //   - `preview_import` ignores it, so folding it into `settings` re-posted
  //     the whole file through the debounced preview for a response
  //     guaranteed identical — ~0.7-1.25 s on precisely the large files that
  //     trigger the cap, and it cleared any visible error on the way past
  //     (review finding #5);
  //   - `settings` is what "Save as filter…" persists, and a one-time "yes,
  //     that column is right" must not become a permanent headless policy
  //     for every future file the glob matches (finding #2 — `save_filter`
  //     strips the field server-side too, so this is belt and braces).
  // It is merged into the settings `doImport` sends, and nowhere else.
  const [acceptedRaw, setAcceptedRaw] = useState<number[]>([]);

  async function refreshFilters(): Promise<void> {
    setFiltersBusy(true);
    try {
      setFilters(await listImportFilters());
    } catch {
      // the filter picker is a convenience — a load failure just leaves it empty
    } finally {
      setFiltersBusy(false);
    }
  }

  useEffect(() => {
    void refreshFilters();
  }, []);

  // Re-preview (debounced) whenever the text or the settings change.
  useEffect(() => {
    if (!text || !settings || settled.current !== pickSeq.current) return;
    const pick = pickSeq.current;
    let cancelled = false;
    const stale = (): boolean => cancelled || pick !== pickSeq.current;
    const timer = setTimeout(() => {
      if (stale()) return;
      setBusy(true);
      importPreview(text, settings, PREVIEW_ROWS)
        .then((p) => {
          if (stale()) return;
          setPreview(p);
          setColumns(p.columns); // resync the optimistic overlay to the confirmed state
          setError(null);
        })
        .catch((e: unknown) => {
          if (!stale()) setError(e instanceof Error ? e.message : "preview failed");
        })
        .finally(() => {
          if (!stale()) setBusy(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text, settings]);

  async function pickFile(f: File): Promise<void> {
    const pick = ++pickSeq.current;
    const stale = (): boolean => pick !== pickSeq.current; // a newer pick took over: this file's results are not shown
    setError(null);
    setPreview(null);
    setColumns([]);
    setImported(false);
    setMissingText("");
    setAcceptedRaw([]);
    setFile(f);
    readFileNames.add(f.name.toLowerCase());
    setBusy(true);
    try {
      const t = await f.text();
      if (stale()) return;
      setText(t);
      const guessed = await importGuess(t);
      if (stale()) return;
      setAllowErrorSuggestions(guessed.error_bindings == null);
      settled.current = pick;
      setSettings(withRememberedImport(guessed));
    } catch (e) {
      if (stale()) return;
      setError(e instanceof Error ? e.message : "couldn't read file");
      setBusy(false);
    }
  }

  function patchSettings(patch: Partial<ImportSettingsWire>): void {
    setImported(false);
    // No formats recorded (a delimiter change re-guessed them server-side):
    // keep the ones the preview applied, or the first role edit -- which
    // records roles -- would read a guessed time-of-day X back as text.
    const shown = columns.some((c) => c.time_format) ? { time_formats: columns.map((c) => c.time_format ?? null) } : {};
    setSettings((s) => (s ? { ...s, ...(s.time_formats == null ? shown : {}), ...patch } : s));
  }

  function setColumnRole(index: number, role: ImportColumnRole): void {
    if (!settings || !columns.length) return;
    setColumns((cs) => cs.map((c, i) => (i === index ? { ...c, role } : c)));
    patchSettings({ roles: withRole(columns, index, role) });
  }

  function setColumnName(index: number, name: string): void {
    if (!settings || !columns.length) return;
    setColumns((cs) => cs.map((c, i) => (i === index ? { ...c, name } : c)));
    patchSettings({ column_names: withColumnName(columns, index, name) });
  }

  function setColumnUnit(index: number, unit: string): void {
    if (!settings || !columns.length) return;
    setColumns((cs) => cs.map((c, i) => (i === index ? { ...c, unit } : c)));
    patchSettings({ column_names: withColumnUnit(columns, index, unit) });
  }

  function setTimeFormat(index: number, format: ImportTimeFormat): void {
    if (!settings || !columns.length) return;
    const patch = withTimeFormat(columns, index, format);
    setColumns((cs) => cs.map((c, i) => ({ ...c, role: patch.roles[i] ?? c.role, ...(i === index ? { time_format: format } : {}) })));
    patchSettings(patch);
  }


  // P1.6 item 4: refusal-with-explanation on mismatch — mirrors the
  // H-template semantics (quickPlotTemplates.resolveTemplate): re-preview
  // the CURRENT file under the CANDIDATE filter's settings, resolve the
  // saved column shape AND line positions against what that produces (plus
  // an INDEPENDENT guess of where this file's data actually starts, review
  // round P1-2 — a saved header/units/label line landing at-or-past that
  // point means it's reading a DIFFERENT file's layout onto this one), and
  // refuse the WHOLE apply (current settings/preview untouched) rather than
  // silently clobbering with a filter that no longer fits — never a partial
  // apply.
  async function applyFilter(name: string): Promise<void> {
    const filt = filters.find((f) => f.name === name);
    if (!filt || !text) return;
    const pick = pickSeq.current;
    setFilterApplying(true);
    try {
      const [fresh, naturalGuess] = await Promise.all([
        importPreview(text, filt.settings, PREVIEW_ROWS),
        importGuess(text),
      ]);
      if (pick !== pickSeq.current) return; // another file was picked meanwhile: this answer is about the old one
      const resolution = resolveImportFilter(filt, fresh, naturalGuess.data_start_line);
      if (!resolution.ok) {
        toast(`can't apply filter "${filt.name}": ${resolution.reason}`, "danger");
        return;
      }
      setImported(false);
      setAllowErrorSuggestions(filt.settings.error_bindings == null);
      setAcceptedRaw([]);  // a new layout is a new set of columns to judge
      setSettings({ ...filt.settings });
      resetErrorEdits();
      setPreview(fresh);
      setColumns(fresh.columns);
      setError(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "couldn't apply filter", "danger");
    } finally {
      setFilterApplying(false);
    }
  }

  async function saveAsFilter(name: string, glob: string): Promise<void> {
    if (!settings) return;
    setError(null);
    try {
      const saved = await saveImportFilter(name, glob, settings);
      setFilters((fs) => [...fs.filter((f) => f.name !== saved.name), saved]);
      toast(`saved filter "${saved.name}"`, "ok");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "save filter failed";
      setError(msg);
      toast(msg, "danger");
    }
  }

  async function removeFilter(name: string): Promise<void> {
    try {
      await deleteImportFilter(name);
      setFilters((fs) => fs.filter((f) => f.name !== name));
    } catch (e) {
      toast(e instanceof Error ? e.message : "delete filter failed", "danger");
    }
  }

  // P1-5 DEFECT 1: derived from `columns` (the optimistic overlay), so a
  // role edit shows the conflict/clears it instantly, same as every other
  // column-edit affordance in this hook.
  const xConflict = useMemo(() => xRoleConflictMessage(columns), [columns]);

  // An acceptance is about the column AS THE USER SAW IT. Re-roling that
  // column away from `categorical` retires the decision rather than leaving
  // it armed for whatever the index means later.
  const acceptedCategorical = useMemo(
    () => acceptedRaw.filter(
      (index) => columns.find((column) => column.index === index)?.role === "categorical",
    ),
    [acceptedRaw, columns],
  );

  // `preview` is the SERVER's answer for the settings as they were up to
  // DEBOUNCE_MS + a round trip ago. Marking a column `categorical` therefore
  // leaves the level-cap problem unreported for that whole window, and Import
  // stayed enabled through it — sending a request the backend rejects with a
  // 422, the exact outcome this guard exists to prevent (review finding #3).
  // The optimistic `columns` overlay is resynced to `preview.columns` the
  // moment a preview lands, so a disagreement about which columns are
  // categorical means precisely "the answer on screen predates this edit":
  // block until the fresh answer arrives, the same way `xConflict` derives
  // from the overlay rather than the server.
  const categoricalPreviewStale = useMemo(
    () => !!preview && columns.some(
      (column, i) => (column.role === "categorical")
        !== (preview.columns[i]?.role === "categorical"),
    ),
    [columns, preview],
  );
  const categoricalBlocked = categoricalPreviewStale || (preview?.categorical_problems ?? []).some(
    (problem) => problem.type === "categorical_level_cap"
      && !acceptedCategorical.includes(problem.index),
  );

  function acceptLargeCategorical(index: number): void {
    setImported(false);
    setAcceptedRaw((current) => (current.includes(index) ? current : [...current, index]));
  }

  /** Undo an acceptance — the original override had no way back once the
   *  button was replaced, so a mis-click was unrecoverable short of
   *  re-picking the file. */
  function unacceptLargeCategorical(index: number): void {
    setAcceptedRaw((current) => current.filter((item) => item !== index));
  }

  async function doImport(): Promise<void> {
    if (!file || !settings || !text) return;
    // Defense in depth: the view disables Import while `xConflict` is set,
    // but doImport itself must also refuse -- never send a request the
    // backend would have to reject (or, worse, that an older backend
    // silently truncated).
    if (xConflict) {
      setError(xConflict);
      return;
    }
    if (categoricalBlocked) {
      setError("Import is paused: review the large categorical column or explicitly import it anyway.");
      return;
    }
    setImporting(true);
    setError(null);
    const pick = pickSeq.current;
    const guard = projectGuard(); // audit D5: the project this import was asked for
    try {
      // The ONLY place the acceptances are sent. `allow_large_categorical`
      // never enters `settings` itself, so it cannot leak into a saved filter
      // or trigger a pointless re-preview.
      const data = await importParse(
        text,
        acceptedCategorical.length ? { ...settings, allow_large_categorical: acceptedCategorical } : settings,
      );
      if (guard.moved()) {
        guard.tell(`“${file.name}” was not imported: another project was opened while it was being read. Import it again to add it to this project.`);
        return;
      }
      const id = nextDatasetId();
      const coded = applyImportCodes(data, missingText); // Missing-value code field: those cells are left out (lib/missingCodes.ts)
      if (coded.error) throw new Error(`Missing-value code: ${coded.error}`);
      // P1.6 item 2: only EXPLICITLY assigned error rows (target !== null)
      // become Dataset.errorRoles — an unassigned suggestion contributes
      // nothing, so a column the user never confirmed a target for imports
      // as a plain, unbound channel rather than guessing one.
      const errorRoles = confirmedErrorBindings(errorRows);
      addDataset({ id, name: file.name, data: coded.data, importedAt: new Date().toISOString(), ...(coded.columnProps ? { columnProps: coded.columnProps } : {}), ...(errorRoles.length ? { errorRoles } : {}) });
      pushRecent(file.name, file.size);
      rememberImport(settings); // Preferences ▸ General (opt-in)
      setStatus(`imported ${file.name} via Import with options${coded.missing ? ` — ${coded.missing} cell${coded.missing === 1 ? "" : "s"} missing by the code` : ""}`);
      toast(`imported ${file.name}`, "ok");
      notifyParserNotes([{ name: file.name, notes: parserNotes(data) }]);
      if (pick === pickSeq.current) setImported(true); // else another file is shown now, and it is not imported
      dropImportProblem(file); // the problems card's row for this file is answered
    } catch (e) {
      const msg = e instanceof Error ? e.message : "import failed";
      if (pick === pickSeq.current) setError(msg);
      toast(msg, "danger");
    } finally {
      setImporting(false);
    }
  }

  function reset(): void {
    pickSeq.current += 1; // a read still in flight is for a file no longer shown
    setFile(null);
    setText("");
    setSettings(null);
    setPreview(null);
    setColumns([]);
    setError(null);
    setImported(false);
    setAcceptedRaw([]);
    setAllowErrorSuggestions(true);
    resetErrorRows();
  }

  // The view always renders `columns` (the optimistic overlay) as the column
  // headers, so an edit shows instantly instead of waiting DEBOUNCE_MS for the
  // server round-trip; `rows`/`raw_lines` still come from the last confirmed
  // preview (they only change once the server actually re-parses).
  const displayPreview = useMemo<ImportPreviewResponse | null>(
    () => (preview ? { ...preview, columns: columns.length ? columns : preview.columns } : null),
    [preview, columns],
  );

  return {
    file,
    text,
    settings,
    preview: displayPreview,
    filters,
    filtersBusy,
    filterApplying,
    busy,
    importing,
    error,
    imported,
    errorRows,
    xConflict,
    categoricalBlocked,
    acceptedCategorical,
    acceptLargeCategorical,
    unacceptLargeCategorical,
    pickFile,
    patchSettings,
    setColumnRole,
    setColumnName,
    setColumnUnit,
    setTimeFormat,
    setErrorTarget,
    setErrorAxis,
    setErrorSide,
    applyErrorSuggestion,
    removeRejectedErrorBinding,
    applyFilter,
    saveAsFilter,
    removeFilter,
    missingText,
    setMissingText,
    doImport,
    reset,
  };
}
