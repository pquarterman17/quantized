// The half of `./sheetProtection` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./sheetProtection` re-exports it, so importers name that module.

import type { Dataset } from "./types";
import { PROTECTED_NOTICE } from "./sheetProtection";

/** The refusal for `ds`, or null when it can be edited. Pure; the caller says it (status line and toast). */
export const protectionRefusal = (ds: Pick<Dataset, "protectedSheet"> | undefined): string | null =>
  ds && ds.protectedSheet === true ? PROTECTED_NOTICE : null;
