// SPC control-chart figure export (gap audit 3.2): `/api/export/spc-chart-figure` renders the chart
// the workshop shows (the SAME per-point limit arrays) as a publication PDF / SVG / PNG with matplotlib.
// A sibling of exportMultivar.ts; imported directly by the SPC view, not re-exported by lib/api.ts.

import { postDownload } from "./http";
import type { SpcNum } from "./statsTestsSpc";

export interface SpcFigurePanelSpec {
  name: string;
  values: SpcNum[];
  center: number;
  center_line?: SpcNum[];
  ucl: SpcNum[];
  lcl: SpcNum[];
  beyond_limits: number[];
  flagged: number[];
}

export interface SpcChartFigureSpec {
  panels: SpcFigurePanelSpec[];
  phases?: string[] | null;
  limits_mode?: string;
  point_labels?: string[] | null;
  title?: string;
  fmt?: string;
  style?: string;
  dpi?: number;
  filename?: string;
}

export function exportSpcChartFigure(body: SpcChartFigureSpec, signal?: AbortSignal): Promise<void> {
  return postDownload("/api/export/spc-chart-figure", body, `control-chart.${body.fmt ?? "pdf"}`, signal);
}
