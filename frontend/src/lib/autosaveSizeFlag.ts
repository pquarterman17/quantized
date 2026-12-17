// The status bar's half of lib/autosaveSizeHint.ts, kept apart so the eager
// bundle carries only this: what a size-caused autosave failure's text starts
// with, and the test for it.

/** What every size explanation (lib/autosaveSizeHint.ts) starts with. */
export const SIZE_ERROR_PREFIX = "workspace too large to autosave";

/** Is a stored health error one of those explanations? */
export function isAutosaveSizeError(error: string | null | undefined): boolean {
  return !!error && error.startsWith(SIZE_ERROR_PREFIX);
}
