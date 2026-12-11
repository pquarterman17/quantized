// The import half of lib/originDataOnly.ts, in its own module so the lazy import chunk carries it and the
// eager entry does not (bundle budget): an imported data-only book is protected like any protected sheet.

import { isDataOnlyMeta } from "./originDataOnly";

/** The dataset patch an imported book gets: protected when it is a data-only book. */
export const dataOnlyPatch = (meta: unknown): { protectedSheet?: true } => (isDataOnlyMeta(meta) ? { protectedSheet: true } : {});
