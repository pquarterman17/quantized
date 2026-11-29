// A formula function refusing its own CONSTANT arguments (an even window, a
// negative order, a cutoff past Nyquist, a window longer than the sheet).
// Unlike a blank cell or a bad value in one row, such an error does not depend
// on the data: the same text fails on every sheet of that size, and an exported
// script would stop on it. `store/derivedColumnRun.ts` (the formula bar) and
// `lib/setColumnValues.ts` (Set Column Values) both refuse on it through
// `constantArgumentRefusal`, before anything is added or recorded.

/** `Error.cause` value that marks a constant-argument error. */
export const ARGUMENT_CAUSE = "argument";

export function argumentError(message: string): Error {
  return new Error(message, { cause: ARGUMENT_CAUSE });
}

export function isArgumentError(e: unknown): boolean {
  return e instanceof Error && e.cause === ARGUMENT_CAUSE;
}
