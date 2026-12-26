// The three quick examples (lib/firstRunExamples), loaded as ONE user action
// through the ordinary `addDataset` entry point. Lazy: the sample gallery's.

import { makeFirstRunExample, type FirstRunExampleKind } from "../lib/firstRunExamples";
import { plotIntentStageTab } from "../lib/stagetab";
import { nextDatasetId } from "./idSeq";
import { useApp } from "./useApp";

/** Synchronous on purpose: a second import step would reopen an async gap in
 *  which a real import could land first and the example pile on top of it.
 *  Never over existing data: a fast double-click dispatches twice. */
export function loadFirstRunExample(kind: FirstRunExampleKind): void {
  const s = useApp.getState();
  if (s.datasets.length > 0) return;
  const example = makeFirstRunExample(kind);
  const ds = { id: nextDatasetId(), name: example.name, data: example.data };
  s.addDataset(ds); // records the one "add dataset" undo entry
  // Grouping + tab ride that same entry: its pre-mutation snapshot already
  // restores both. `setGroupKey` would push a SECOND "change group" entry
  // (one Undo then leaves an ungrouped dataset behind) and record a macro
  // step the user never took. The tab is plot-intent routing (the rule
  // "Plot (make active)" uses), so a Worksheet-tab start still shows a plot.
  useApp.setState({ groupKey: example.groupKey, ...(example.yKeys ? { yKeys: example.yKeys } : {}), stageTab: plotIntentStageTab(ds) });
  s.setStatus(`loaded example: ${example.description}`);
}
