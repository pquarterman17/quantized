// A recorded fit step keeps the starts the user typed and says which were
// automatic (`autoStart`, the indices whose start the data chose). A replay
// guesses those again on the data it is about to fit, instead of reusing the
// first dataset's guess (pass 20, U3). Lazy: only the pipeline replay loads it.

import { autoGuess } from "./api/curvefit";
import type { FitSpec } from "./types";

/** `spec.p0` with every automatic, free entry re-guessed from `x`/`y` and
 *  clipped into the recorded bounds; a typed or held start is returned as it
 *  was, and so is an automatic one whose guess is not finite. */
export async function replayStarts(
  spec: FitSpec,
  x: number[],
  y: number[],
  guess: typeof autoGuess = autoGuess,
): Promise<number[] | undefined> {
  if (!spec.p0 || !spec.autoStart?.length) return spec.p0;
  const g = (await guess(spec.model, x, y)).p0;
  return spec.p0.map((recorded, i) => {
    const v = g[i];
    if (!spec.autoStart!.includes(i) || spec.fixed?.[i] || typeof v !== "number" || !Number.isFinite(v)) return recorded;
    return Math.min(Math.max(v, spec.lower?.[i] ?? -Infinity), spec.upper?.[i] ?? Infinity);
  });
}
