// "What is this?" (GUI redesign 6.3): when the import recorded no technique and
// the columns only suggest one, a row asks instead of guessing. Never modal; an
// answer is saved on the dataset, "Not now" hides it for this session.

import { askCandidates } from "../../lib/techniqueGuidance";
import { TECHNIQUE_WORKFLOWS } from "../../lib/techniqueWorkflow";
import type { Technique } from "../../lib/types";
import { chooseTechnique } from "../../store/analysisWindowActions";
import { useTechniqueAsk } from "../../store/techniqueAsk";
import { useShownDataset } from "../../store/useShownDataset";
import { Button } from "../primitives/ButtonSelect";

export default function TechniqueBanner() {
  const ds = useShownDataset();
  const dismissed = useTechniqueAsk((s) => s.dismissed);
  const dismiss = useTechniqueAsk((s) => s.dismiss);
  const candidates = ds && !dismissed.includes(ds.id) ? askCandidates(ds) : [];
  if (!ds || candidates.length === 0) return null;
  // The row goes once answered: keep focus off <body>, where Delete removes the dataset.
  const answered = (el: HTMLElement) => el.ownerDocument.querySelector<HTMLElement>("[data-technique-chip]")?.focus();
  const choose = (el: HTMLElement, technique: Technique) => {
    answered(el);
    chooseTechnique(ds.id, technique);
  };
  return (
    <div className="qzk-techask" role="region" aria-label="What is this data?">
      <span className="qzk-techask-q" title={ds.name}>
        <strong>What is this?</strong> {ds.name}
      </span>
      {candidates.map((c) => (
        <Button key={c.technique} size="sm" type="button" title={`Suggested because ${c.reason}`} onClick={(e) => choose(e.currentTarget, c.technique)}>
          {TECHNIQUE_WORKFLOWS[c.technique].label}
        </Button>
      ))}
      <Button size="sm" type="button" title="Treat it as general data and stop asking" onClick={(e) => choose(e.currentTarget, "generic")}>
        Something else
      </Button>
      <Button
        size="sm"
        variant="ghost"
        type="button"
        title="Hide this for now"
        onClick={(e) => {
          answered(e.currentTarget);
          dismiss(ds.id);
        }}
      >
        Not now
      </Button>
    </div>
  );
}
