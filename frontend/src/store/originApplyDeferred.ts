// Whether an Origin-figure apply is still waiting on something it needs (a source
// book, the apply chunk, or the apply body itself), so the Stage's sign
// (lib/pageOpenSign.ts) holds until none is. Split out of store/originFigureApply.ts
// (bundle diet slice 41) so the sign and the eager `applyOriginFigure` facade read
// the count without pulling the preflights into the entry chunk.
let deferred = 0;

export const originApplyDeferred = (): boolean => deferred > 0;

/** One more apply is waiting; pair with `endOriginApplyDeferred`. */
export const beginOriginApplyDeferred = (): void => {
  deferred++;
};

export const endOriginApplyDeferred = (): void => {
  deferred--;
};

/** Count `pending` (a call that waited for the apply body to load) as deferred until it settles. */
export function holdOriginApplyDeferred(pending: Promise<unknown>): void {
  deferred++;
  void pending.then(
    () => undefined,
    () => undefined,
  ).finally(() => void deferred--);
}
