import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useActiveDataset, useApp } from "../../../store/useApp";
import AnalysisInputReview from "../analysisselection/AnalysisInputReview";
import PeakBatchSection from "./PeakBatchSection";
import PeakByLevelSection from "./PeakByLevelSection";
import type { PeakFindParams } from "./peakFindParams";

export default function PeakAnalysisInputs({ params }: { params: PeakFindParams }) {
  // The worksheet Peaks analyses: its own selection's (a handoff keeps its sheet), else the active one.
  const fallback = useActiveDataset();
  const id = useAnalysisSelection((state) => toolSelectionOf(state, "peaks")?.items[0]?.datasetId);
  const active = useApp((state) => (id ? state.datasets.find((d) => d.id === id) : undefined)) ?? fallback;
  return <>
    <AnalysisInputReview toolId="peaks" singleY supportsBatch />
    <AnalysisRangeSection toolId="peaks" active={active} noun="Peak range" testId="peaks-range" />
    <PeakBatchSection params={params} />
    <PeakByLevelSection params={params} />
  </>;
}
