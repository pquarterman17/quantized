// Folder-level bulk operations (project-organization plan item 8) — module-
// level helpers the FolderRow context menu drives. Each op resolves the
// folder's WHOLE subtree of datasets (lib/foldertree.subtreeDatasets — tree
// render order, so exports mirror the Library) and reuses the store's existing
// bulk primitives (selectIds / applyCorrectionsToMany / removeDatasets) plus
// the shared template-run core; no new state lives here.

import { xChoiceFromParams, xParamFields } from "../../lib/batchSummaryX";
import { exportConsolidated } from "../../lib/api";
import { unmaskedForExport } from "../../lib/liveErrorRoles";
import { subtreeDatasets } from "../../lib/foldertree";
import {
  extractOutputs,
  loadTemplates,
  summaryDataset,
  type BatchRow,
} from "../../lib/template";
import type { Dataset, FolderNode } from "../../lib/types";
import { runCancellable } from "../../store/pendingOpActions";
import { ACCENTS } from "../../store/prefs";
import { toast } from "../../store/toasts";
import { asOneEditStep } from "../../store/undoStep";
import { nextDatasetId, useApp } from "../../store/useApp";
import { askParams, type ParamField } from "../overlays/ParamDialog";
import { projectGuard } from "../../store/projectGuard";
import { runTemplateOnDataset } from "../workshops/pipeline/runTemplate";

/** The folder's whole-subtree datasets, in Library render order. */
export function folderContents(folderId: string): Dataset[] {
  const s = useApp.getState();
  return subtreeDatasets(s.folders, s.datasets, folderId);
}

/** Replace the multi-selection with the folder's contents (never moves the
 *  plotted dataset) — the primitive that lets every existing selection-based
 *  bulk op (merge / remove / apply-to-selected / move) work folder-wise. */
export function selectFolderContents(folder: FolderNode): void {
  const members = folderContents(folder.id);
  useApp.getState().selectIds(members.map((d) => d.id));
  useApp.getState().setStatus(`selected ${members.length} dataset(s) in "${folder.name}"`);
}

/** Folder Properties dialog (plan #13 sub-item 4): name/notes/colour, plus a
 *  default analysis template WHEN any are saved (`loadTemplates` — omitted
 *  entirely otherwise, matching the same gate `runTemplateOnFolder`'s menu
 *  item already uses). Reuses the generic `askParams` prompt (same one
 *  `runTemplateOnFolder`/the smart-folder save button already use) rather
 *  than a bespoke dialog component. `renameFolder` still owns the name (it
 *  has its own blank-name guard); this only patches notes/color/
 *  defaultTemplate via the `updateFolder` store action. Both land as ONE
 *  undo step. */
export async function openFolderProperties(folder: FolderNode): Promise<void> {
  const templates = loadTemplates();
  const NONE = "(none)";
  const fields: ParamField[] = [
    { key: "name", label: "Name", type: "text", default: folder.name },
    { key: "notes", label: "Notes", type: "text", default: folder.notes ?? "" },
    { key: "color", label: "Color", type: "select", default: folder.color ?? NONE, options: [NONE, ...ACCENTS] },
    ...(templates.length
      ? [
          {
            key: "defaultTemplate",
            label: "Default template",
            type: "select",
            default: folder.defaultTemplate ?? NONE,
            options: [NONE, ...templates.map((t) => t.name)],
            hint: "pre-selected by “Run analysis template on folder…”",
          } as ParamField,
        ]
      : []),
  ];
  const picked = await askParams(`Properties — "${folder.name}"`, fields, { confirmLabel: "Apply" });
  if (!picked) return;

  const s = useApp.getState();
  const name = String(picked.name).trim();
  // One dialog, one undo step: the rename and the properties fold together.
  asOneEditStep(useApp.getState, "edit folder properties", () => {
    if (name) s.renameFolder(folder.id, name);
    s.updateFolder(folder.id, {
      notes: String(picked.notes).trim() || undefined,
      color: picked.color === NONE ? undefined : String(picked.color),
      ...(templates.length
        ? { defaultTemplate: picked.defaultTemplate === NONE ? undefined : String(picked.defaultTemplate) }
        : {}),
    });
  });
  toast(`updated "${name || folder.name}" properties`);
}

/** Export a specific set of datasets side-by-side as one consolidated CSV —
 *  the shared core behind `exportFolderCsv` (a folder's whole subtree) AND
 *  the multi-select bar's "Export" (an arbitrary selection, plan #13
 *  sub-item 3): same #38 resolve-pending-first + toast/status behaviour
 *  either way, just keyed by an explicit id list instead of a folder. */
export async function exportDatasets(ids: string[], filename: string, label: string): Promise<void> {
  if (ids.length === 0) return;
  try {
    // P3.4: a StatusBar op with a Cancel that aborts the request; a cancelled
    // export saves no file and raises no error toast.
    const done = await runCancellable(`Exporting ${ids.length} dataset${ids.length === 1 ? "" : "s"}…`, async (signal) => {
      // #38 deferred edge: the set very often includes datasets that were
      // never activated/rendered — resolve them all first (bounded
      // concurrency) rather than silently exporting previews.
      const resolved = await useApp.getState().resolveDatasets(ids);
      signal.throwIfAborted();
      await exportConsolidated({
        datasets: resolved.map((d) => ({ dataset: unmaskedForExport(d.data, d.columnProps), name: d.name })),
        filename,
      }, signal);
      return resolved.length;
    });
    if (!done) {
      useApp.getState().setStatus("export cancelled");
      return;
    }
    const msg = `exported ${done.value} dataset(s)${label}`;
    useApp.getState().setStatus(msg);
    toast(msg, "info", { replaces: "file-saved" });
  } catch (e) {
    const msg = `export failed: ${e instanceof Error ? e.message : "error"}`;
    useApp.getState().setStatus(msg);
    toast(msg, "danger");
  }
}

/** Export every dataset in the folder side-by-side as one consolidated CSV. */
export async function exportFolderCsv(folder: FolderNode): Promise<void> {
  const members = folderContents(folder.id);
  await exportDatasets(
    members.map((d) => d.id),
    `${folder.name.replace(/[^A-Za-z0-9._-]/g, "_")}.csv`,
    ` from "${folder.name}"`,
  );
}

/** Copy the ACTIVE dataset's corrections onto every dataset in the folder —
 *  each target re-derived from its own raw (applyCorrectionsToMany). */
export async function applyActiveCorrectionsToFolder(folder: FolderNode): Promise<void> {
  const s = useApp.getState();
  const src = s.datasets.find((d) => d.id === s.activeId);
  if (!src?.corrections) return; // menu item is gated on this — belt and braces
  const ids = folderContents(folder.id).map((d) => d.id);
  if (ids.length === 0) return;
  const applied = await s.applyCorrectionsToMany(src.id, ids);
  // A partial failure was already toasted (danger) by the store action.
  if (applied === ids.filter((id) => id !== src.id).length) {
    toast(`applied corrections to ${applied} dataset(s) in "${folder.name}"`);
  }
}

/** Ask which saved analysis template to run, then run it over every dataset in
 *  the folder — the folder-scoped twin of the #3 file batch: per-dataset #36
 *  reports plus one summary worksheet, recording suppressed while it runs. */
export async function runTemplateOnFolder(folder: FolderNode): Promise<void> {
  const members = folderContents(folder.id);
  const templates = loadTemplates();
  if (members.length === 0 || templates.length === 0) return;
  // Folder Properties' default template (sub-item 4) pre-selects the picker
  // when it still names a template that exists; a stale/renamed name just
  // falls back to the first loaded template, same as before this existed.
  const defaultName =
    folder.defaultTemplate && templates.some((t) => t.name === folder.defaultTemplate)
      ? folder.defaultTemplate
      : templates[0].name;
  const picked = await askParams(`Run template on "${folder.name}"`, [
    {
      key: "template",
      label: "Template",
      type: "select",
      default: defaultName,
      options: templates.map((t) => t.name),
      hint: `runs on ${members.length} dataset(s)`,
    },
    ...xParamFields(),
  ], { confirmLabel: "Run template" });
  if (!picked) return; // cancelled
  const t = templates.find((x) => x.name === String(picked.template));
  if (!t) return;
  const xChoice = xChoiceFromParams(picked);

  const s = useApp.getState();
  s.setPipelineRunning(true); // suppress self-recording, like the file batch
  const rows: BatchRow[] = [];
  let failures = 0;
  /** Each member as the template found it (C9): a step may append a column to its target in
   *  place, so the store's copy after the run is no longer the input. */
  const inputs = new Map<string, Dataset | undefined>();
  // Audit D1: the run belongs to the project it started in (store/projectGuard.ts). Another project opened
  // meanwhile stops it: no later dataset, no summary sheet, nothing written there, and one notice.
  const guard = projectGuard();
  const signal = guard.signal();
  try {
    for (const d of members) {
      try {
        inputs.set(d.id, await useApp.getState().resolveDataset(d.id).catch(() => undefined));
        if (guard.moved()) break;
        const row = await runTemplateOnDataset(t, d.id, d.name, signal);
        if (guard.moved()) break;
        rows.push(row);
        if (row.failed) failures++;
      } catch (e) {
        if (guard.moved()) break;
        // One bad dataset yields a flagged row, never a dead run (#3 parity).
        rows.push({
          file: d.name,
          input: { metadata: d.data.metadata ?? {}, labels: d.data.labels },
          values: extractOutputs(t.outputs, undefined),
          failed: e instanceof Error ? e.message : "error",
        });
        failures++;
      }
    }
    if (guard.moved()) {
      const left = members.length - rows.length;
      return guard.tell(
        `“${t.name}” on “${folder.name}” stopped: another project was opened while it ran. `
          + `${left} of ${members.length} dataset${members.length === 1 ? "" : "s"} ${left === 1 ? "was" : "were"} not processed and no summary sheet was made; `
          + "nothing was added to the project now open.",
      );
    }
    const data = summaryDataset(t.name, t.outputs.length ? t.outputs : ["R2"], rows, xChoice, members.map((m) => inputs.get(m.id)));
    useApp.getState().addDataset({ id: nextDatasetId(), name: `${t.name} — ${folder.name} (${rows.length})`, data });
    const blank = (data.metadata["summaryX"] as { missing?: string[] } | undefined)?.missing ?? [];
    toast(
      (failures
        ? `folder run done — ${failures}/${rows.length} dataset(s) flagged`
        : `folder run done — ${rows.length} dataset(s)`)
        + (blank.length ? `; X left blank for ${blank.length}: ${blank.join("; ")}` : ""),
      failures || blank.length ? "danger" : undefined,
    );
  } finally {
    guard.release();
    useApp.getState().setPipelineRunning(false);
  }
}
