// A "?" button's click: Help in a popover beside it (lazy).

import { onLoadFailure, runLazy } from "./runLazy";

export function helpBeside(anchor: HTMLElement, topic: string): void {
  void runLazy("Loading help…", () => import("../components/overlays/HelpPopover")).then((m) => m.openHelpPopover(anchor, topic), onLoadFailure);
}
