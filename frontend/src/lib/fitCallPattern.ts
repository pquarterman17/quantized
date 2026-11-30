// The ONE text test for "this formula reads a saved fit": `fit(` or `fitval(`, with optional whitespace before the
// "(" (the parser accepts `fit ("M").A`). The app's guards (lib/derivedFitRefs.ts, lib/setColumnValues.ts,
// store/computedColumns.ts) and the script exporter (lib/pipelineFitRefs.ts) all import it, so they cannot disagree
// on what counts as a fit reference. No imports: it stays safe for the eager bundle.

export const FIT_CALL_RE = /\bfit(val)?\s*\(/;
