// Plot > Smart auto-scale. It picks log or linear from the plotted data, which only the mounted stage holds.

import { stageActions } from "../components/Stage/stageActionsBridge";
import type { StoreGet } from "../lib/exportActive";
import type { Action } from "../store/commands";

export const smartAutoscaleAction = (s: StoreGet): Action => ({
  id: "smart-autoscale",
  group: "Plot",
  section: "Axes",
  label: "Smart auto-scale",
  run: () => {
    const actions = stageActions();
    if (actions) actions.smartScale();
    else s().setStatus("No graph is ready for Smart auto-scale", "warn");
  },
});
