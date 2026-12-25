// One lazy host for the analysis-extras tool windows (surface fit, optical gap,
// ellipse fit): AppOverlays mounts only this when any is open, and each panel
// is its own chunk behind it, fetched the first time its command runs.

import { lazyRegion } from "../../../lib/lazyRegion";
import { useAnalysisExtras } from "../../../store/analysisExtras";

const PeakTrackPanel = lazyRegion(() => import("../peaktrack/PeakTrackPanel"), "Peak tracking");
const RelaxationPanel = lazyRegion(() => import("../relaxation/RelaxationPanel"), "Relaxation fits");
const ErrorPropPanel = lazyRegion(() => import("../errorprop/ErrorPropPanel"), "Error propagation");
const SurfaceFitPanel = lazyRegion(() => import("../surfacefit/SurfaceFitPanel"), "Surface fit");
const OpticalGapPanel = lazyRegion(() => import("../opticalgap/OpticalGapPanel"), "Optical gap");
const EllipseFitPanel = lazyRegion(() => import("../implicitfit/EllipseFitPanel"), "Ellipse fit");
const MapOpsPanel = lazyRegion(() => import("../mapops/MapOpsPanel"), "Map operations");
const MapGridPanel = lazyRegion(() => import("../mapgrid/MapGridPanel"), "Map gridding");
const MapAnalysisPanel = lazyRegion(() => import("../mapanalysis/MapAnalysisPanel"), "Map analysis");
const MapStackFitPanel = lazyRegion(() => import("../mapstackfit/MapStackFitPanel"), "Map stack fit");
const TimeSeriesPanel = lazyRegion(() => import("../timeseries/TimeSeriesPanel"), "Time series");
const SpectroExtrasPanel = lazyRegion(() => import("../spectroextras/SpectroExtrasPanel"), "Band deconvolution and 2-D correlation");
const CurveMeasurePanel = lazyRegion(() => import("../curvemeasure/CurveMeasurePanel"), "Crossings and rise time");
const GraphBrowserPanel = lazyRegion(() => import("../graphbrowser/GraphBrowserPanel"), "Graph browser");
const MathExtrasPanel = lazyRegion(() => import("../mathextras/MathExtrasPanel"), "Area, interpolation and solver");
const ForceCurvePanel = lazyRegion(() => import("../forcecurve/ForceCurvePanel"), "Force curve");
const PowerPanel = lazyRegion(() => import("../statspower/PowerPanel"), "Power and sample size");
const SansPanel = lazyRegion(() => import("../sans/SansPanel"), "Small-angle scattering");
const ProbabilityPanel = lazyRegion(() => import("../statspower/ProbabilityPanel"), "Probability calculator");

export default function AnalysisExtrasHost() {
  const open = useAnalysisExtras((s) => s.open);
  return (
    <>
      {open.includes("surface-fit") && <SurfaceFitPanel />}
      {open.includes("optical-gap") && <OpticalGapPanel />}
      {open.includes("ellipse-fit") && <EllipseFitPanel />}
      {open.includes("map-ops") && <MapOpsPanel />}
      {open.includes("map-grid") && <MapGridPanel />}
      {open.includes("map-analysis") && <MapAnalysisPanel />}
      {open.includes("map-stack-fit") && <MapStackFitPanel />}
      {open.includes("time-series") && <TimeSeriesPanel />}
      {open.includes("spectro-extras") && <SpectroExtrasPanel />}
      {open.includes("curve-measure") && <CurveMeasurePanel />}
      {open.includes("math-extras") && <MathExtrasPanel />}
      {open.includes("graph-browser") && <GraphBrowserPanel />}
      {open.includes("force-curve") && <ForceCurvePanel />}
      {open.includes("stats-power") && <PowerPanel />}
      {open.includes("prob-calc") && <ProbabilityPanel />}
      {open.includes("sans") && <SansPanel />}
      {open.includes("peak-track") && <PeakTrackPanel />}
      {open.includes("relaxation") && <RelaxationPanel />}
      {open.includes("error-propagation") && <ErrorPropPanel />}
    </>
  );
}
