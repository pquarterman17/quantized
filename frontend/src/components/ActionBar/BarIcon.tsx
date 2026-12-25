// The bar's icons: the toolbar's own SVG set, plus the few only the bar draws (kept here so they ship with it).

import type { ReactNode } from "react";

import * as G from "../../lib/glyphs";
import ToolbarIcon from "../Stage/ToolbarIcons";

const EXTRA: Record<string, ReactNode> = {
  [G.actionUndo]: <path d="M5.5 3L2.5 6l3 3M2.5 6H10a3.5 3.5 0 010 7H6.5" />,
  [G.actionRedo]: <path d="M10.5 3l3 3-3 3M13.5 6H6a3.5 3.5 0 000 7h3.5" />,
  [G.actionPreviousView]: <><path d="M7 4L3 8l4 4M3 8h10.5" /></>,
  [G.actionAddRows]: <><rect x="2.5" y="8.5" width="11" height="5" rx=".8" /><path d="M8 2v4.5M5.8 4.2h4.4" /></>,
  [G.actionDeleteRows]: <><rect x="2.5" y="8.5" width="11" height="5" rx=".8" /><path d="M5.8 4.2h4.4" /></>,
  "▣": <><rect x="2.5" y="2.5" width="11" height="11" rx=".8" strokeDasharray="2.2 1.6" /><rect x="5.5" y="5.5" width="5" height="5" fill="currentColor" stroke="none" /></>,
  [G.mapPolygonRoi]: <path d="M8 2.5l5.5 4-2 6.5h-7l-2-6.5z" />,
  [G.mapPickPoint]: <><circle cx="8" cy="8" r="5" /><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" /></>,
  [G.presetSpline]: <><ellipse cx="8" cy="8" rx="5.8" ry="4.6" /><ellipse cx="8.6" cy="8.2" rx="2.8" ry="1.9" /></>,
  [G.arrangePanels]: <path d="M5 1.8V11h9.2M1.8 5H11v9.2" />,
  [G.plotLine]: <path d="M2.5 2.5v11h11M5 10.5l3-3.5 2 1.8 3-4.3" />,
};

export default function BarIcon({ glyph }: { glyph: string }) {
  const body = EXTRA[glyph];
  if (!body) return <ToolbarIcon glyph={glyph} />;
  return (
    <svg className="qzk-tool-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {body}
    </svg>
  );
}
