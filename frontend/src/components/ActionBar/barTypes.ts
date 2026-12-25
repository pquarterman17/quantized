// The Action bar as data. A set (graph, worksheet, map) is a list of groups of controls; ActionBarRow draws them and
// ./BarControls is the only place that builds a button, so moving to other button primitives is one file's change.

import type { ReactNode } from "react";

import type { ContextMenuItem } from "../overlays/contextMenuTypes";

export interface BarButtonSpec {
  type: "button";
  id: string;
  /** Accessible name and tooltip title: the command's own label where there is a command. */
  name: string;
  desc?: string;
  /** Already formatted for this platform. */
  shortcut?: string;
  glyph?: string;
  /** Visible text; it must be part of `name` (WCAG 2.5.3). */
  text?: string;
  /** Present on toggles and tools. */
  pressed?: boolean;
  /** Why it cannot run now; null or absent = it can. The button stays focusable and says this when pressed. */
  off?: string | null;
  run: () => void;
}

export interface BarMenuSpec {
  type: "menu";
  id: string;
  name: string;
  desc?: string;
  glyph?: string;
  text?: string;
  /** One of the menu's modes is on now. */
  pressed?: boolean;
  off?: string | null;
  /** Built when the menu opens, so it never shows stale state. */
  items: () => ContextMenuItem[];
}

export interface BarSplitSpec {
  type: "split";
  id: string;
  main: BarButtonSpec;
  menu: BarMenuSpec;
}

/** Anything that is not a button (a field, a picker); `items` stand in for it in the More menu. */
export interface BarNodeSpec {
  type: "node";
  id: string;
  node: ReactNode;
  items: () => ContextMenuItem[];
}

export type BarControl = BarButtonSpec | BarMenuSpec | BarSplitSpec | BarNodeSpec;

export interface BarGroup {
  id: string;
  label: string;
  controls: BarControl[];
  /** A narrower form of the same controls (./barFit). */
  compact?: BarControl[];
}
