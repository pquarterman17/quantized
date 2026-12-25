// The "Set technique" radio rows, shared by the status-bar chip and
// Analyze > Recent and suggested. Lazy: both hosts load after the app.

import { TECHNIQUE_CHOICES, techniqueOverrideOf } from "../../lib/windowLayout/analysisGuide";
import { techniqueOf } from "../../lib/techniqueDefaults";
import { TECHNIQUE_WORKFLOWS } from "../../lib/techniqueWorkflow";
import type { Dataset, Technique } from "../../lib/types";
import { chooseTechnique } from "../../store/analysisWindowActions";
import type { ContextMenuItem } from "../overlays/ContextMenu";

export function techniqueRows(ds: Dataset): ContextMenuItem[] {
  const override = techniqueOverrideOf(ds);
  const row = (technique: Technique | null, label: string): ContextMenuItem => ({
    label,
    radio: true,
    checked: override === technique,
    run: () => chooseTechnique(ds.id, technique),
  });
  return [
    { header: "Technique (saved with the dataset)" },
    row(null, `As imported (${TECHNIQUE_WORKFLOWS[techniqueOf(ds)].label})`),
    ...TECHNIQUE_CHOICES.map((c) => row(c.technique, c.label)),
  ];
}
