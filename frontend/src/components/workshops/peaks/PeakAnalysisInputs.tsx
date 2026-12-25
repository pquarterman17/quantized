import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useActiveDataset, useApp } from "../../../store/useApp";
import AnalysisInputReview from "../analysisselection/AnalysisInputReview";
import PeakBatchSection from "./PeakBatchSection";
import PeakByLevelSection from "./PeakByLevelSection";
import type { PeakFindParams } from "./peakFindParams";
import PeakPointSetting from "./PeakPointSetting";
import type { DirectionChoice, PeakPoint } from "../../../lib/peakDirection";

interface Props { params: PeakFindParams; onPoint: (p: PeakPoint) => void; used: DirectionChoice | null }

export default function PeakAnalysisInputs({ params, onPoint, used }: Props) {
  // The worksheet Peaks analyses: its own selection's (a handoff keeps its sheet), else the active one.
  const fallback = useActiveDataset();
  const id = useAnalysisSelection((state) => toolSelectionOf(state, "peaks")?.items[0]?.datasetId);
  const active = useApp((state) => (id ? state.datasets.find((d) => d.id === id) : undefined)) ?? fallback;
  // data-enter="own": these settings re-find as they change, so Enter in one must not fit the old list.
  return <div data-enter="own">
    <AnalysisInputReview toolId="peaks" singleY supportsBatch />
    <AnalysisRangeSection toolId="peaks" active={active} noun="Peak range" testId="peaks-range" />
    <PeakPointSetting point={params.point} onPoint={onPoint} used={used} />
    <PeakBatchSection params={params} />
    <PeakByLevelSection params={params} />
  </div>;
}
