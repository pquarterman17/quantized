// Correcting a dataset's technique: the chip, the "What is this?" row, Analyze's
// flyout and the Analysis window, and the "Set technique" radio rows the chip and
// the flyout share. Apart from ./analysisWindowActions so the chip
// and the row, which load with the app, do not bring the analysis tools with them.

import { techniqueOf } from "../lib/techniqueDefaults";
import { TECHNIQUE_WORKFLOWS } from "../lib/techniqueWorkflow";
import { TECHNIQUE_CHOICES, TECHNIQUE_OVERRIDE_KEY, techniqueOverrideOf } from "../lib/windowLayout/analysisGuide";
import type { DataStruct, Dataset, Technique } from "../lib/types";
import { resolvePendingEdit } from "./pendingEdit";
import { useApp } from "./useApp";

const withMeta = (data: DataStruct, technique: Technique | null): DataStruct => {
  const metadata = { ...data.metadata };
  if (technique) metadata[TECHNIQUE_OVERRIDE_KEY] = technique;
  else delete metadata[TECHNIQUE_OVERRIDE_KEY];
  return { ...data, metadata };
};

/** Save (or clear, with null) the guide's technique override on the dataset,
 *  as one undo step. A lazy Origin preview loads its full data first (its load
 *  replaces the data, which would drop a choice written into the preview). */
export function setTechniqueOverride(datasetId: string, technique: Technique | null): string {
  const s = useApp.getState();
  const ds = s.datasets.find((d) => d.id === datasetId);
  if (!ds) return "That dataset is no longer in the project.";
  if (resolvePendingEdit(useApp.getState, ds, "set the technique", () => void setTechniqueOverride(datasetId, technique))) {
    return "Loading the full worksheet; the technique is saved once it has loaded.";
  }
  if ((ds.data.metadata?.[TECHNIQUE_OVERRIDE_KEY] ?? null) === technique) return "No change.";
  s.recordHistory("set technique");
  useApp.setState((st) => ({
    datasets: st.datasets.map((d) =>
      d.id === datasetId ? { ...d, data: withMeta(d.data, technique), ...(d.raw ? { raw: withMeta(d.raw, technique) } : {}) } : d,
    ),
  }));
  return technique
    ? `Technique set to ${TECHNIQUE_WORKFLOWS[technique].label} for ${ds.name}. Ctrl+Z undoes.`
    : `Technique reset to what the import recorded for ${ds.name}. Ctrl+Z undoes.`;
}

/** `setTechniqueOverride`, its sentence said in the status line. */
export function chooseTechnique(datasetId: string, technique: Technique | null): void {
  const said = setTechniqueOverride(datasetId, technique);
  useApp.getState().setStatus(said);
}

/** Menu rows, typed here because store/ does not import from components/. */
type TechniqueRow = { header: string } | { label: string; radio: true; checked: boolean; run: () => void };

export function techniqueRows(ds: Dataset): TechniqueRow[] {
  const override = techniqueOverrideOf(ds);
  const row = (technique: Technique | null, label: string): TechniqueRow => ({
    label,
    radio: true,
    checked: override === technique,
    run: () => {
      chooseTechnique(ds.id, technique);
      // The menu row is gone: keep focus off <body>, where Delete removes the dataset.
      document.querySelector<HTMLElement>("[data-technique-chip]")?.focus(); // own-document: main-only (the chip is in the main window's status bar)
    },
  });
  return [
    { header: "Technique (saved with the dataset)" },
    row(null, `As imported (${TECHNIQUE_WORKFLOWS[techniqueOf(ds)].label})`),
    ...TECHNIQUE_CHOICES.map((c) => row(c.technique, c.label)),
  ];
}
