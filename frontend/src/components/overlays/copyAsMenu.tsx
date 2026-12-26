// "Copy as…" (Ctrl+Shift+C): the choices of the Action bar's Copy menu, as a
// menu in the middle of the window. Lazy.

import type { StoreGet } from "../../lib/exportActive";
import { clipboardImageSupported, clipboardSvgSupported } from "../../lib/clipboard";
import { focusedDoc } from "../../lib/focusedDoc";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { viewMode } from "../../store/viewAs";
import { stageActions } from "../Stage/stageActionsBridge";
import type { PlotStageActions } from "../Stage/usePlotStageActions";
import ContextMenu, { type ContextMenuItem } from "./ContextMenu";
import { openFloating } from "./floating";

export function copyAsItems(get: StoreGet): ContextMenuItem[] {
  const s = get();
  const actions = stageActions();
  const noGraph = actions && viewMode(s) === "overlay" ? null : "Needs a single graph on screen: choose View as Overlay";
  const act = (label: string, off: string | null, run: (a: PlotStageActions) => unknown): ContextMenuItem => ({
    label, disabled: off !== null, title: off ?? undefined, run: () => { if (actions) void run(actions); },
  });
  return [
    {
      label: "Figure", disabled: !s.activeId, title: s.activeId ? undefined : "Import or select a dataset first",
      run: () => void runLazy("Loading figure copy…", () => import("../../lib/copyFigureCommand")).then((m) => m.runCopyFigureCommand(get), onLoadFailure),
    },
    act("Figure (vector)", noGraph ?? (clipboardSvgSupported() ? null : "This browser cannot copy vector graphics"), (a) => a.copyFigureSvg?.()),
    act("Image (screen)", noGraph ?? (clipboardImageSupported() ? null : "This browser cannot copy images"), (a) => a.snapshot()),
    act("Data (TSV)", noGraph, (a) => a.copyData()),
  ];
}

export function openCopyAsMenu(get: StoreGet): void {
  const doc = focusedDoc();
  const view = doc.defaultView ?? window;
  openFloating(doc, (close) => (
    <ContextMenu x={view.innerWidth / 2 - 100} y={view.innerHeight / 3} items={copyAsItems(get)} ariaLabel="Copy as" help={{ label: "copying a graph", query: "export figure" }} onClose={close} />
  ));
}
