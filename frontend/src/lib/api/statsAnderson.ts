// `/api/stats/anderson` — the normality test the Distribution platform uses
// above the Shapiro-Wilk limit. Its own file (like statsDescriptive.ts) so
// only the lazy Distribution chunk pays for it.

import { postJSON } from "./http";
import type { CalcResult } from "../types";

export function statsAnderson(x: number[]): Promise<CalcResult> {
  return postJSON("/api/stats/anderson", { x });
}
