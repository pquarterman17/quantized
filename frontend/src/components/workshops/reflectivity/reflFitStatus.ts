// Reflectivity fit — what the status rows say. "The optimiser stopped normally"
// (`success`) and "the model describes the data" (`verdict`, judged once, in
// calc/refl_fit_verdict.py) are different facts, so they are two lines: only the
// second can make a fit green. A result without a verdict (saved before the
// judgement existed) is never green: it says it was not assessed.

import type { ReflFitResult } from "../../../lib/api/reflectivity";

export type Tone = "ok" | "warn" | "danger" | "muted";

export interface StatusLine {
  text: string;
  tone: Tone;
}

export interface FitStatus {
  optimiser: StatusLine;
  quality: StatusLine;
  /** "Try several starting points" advice, when a single start is not enough to trust. */
  advice: string | null;
}

export const TONE_COLOUR: Record<Tone, string> = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  danger: "var(--danger)",
  muted: "var(--text-faint)",
};

export function fitStatus(res: Pick<ReflFitResult, "success" | "message" | "verdict">): FitStatus {
  const optimiser: StatusLine = {
    text: `${res.success ? "optimiser stopped normally" : "optimiser did not converge"} — ${res.message}`,
    tone: res.success ? "muted" : "warn",
  };
  const v = res.verdict;
  if (!v) {
    return {
      optimiser,
      quality: { text: "Goodness of fit was not assessed for this saved fit; judge it from the residuals.", tone: "muted" },
      advice: null,
    };
  }
  const tone: Tone = v.status === "good" ? "ok" : v.status === "poor" ? "danger" : "muted";
  return { optimiser, quality: { text: v.message, tone }, advice: v.advice };
}
