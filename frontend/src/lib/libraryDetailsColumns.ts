// Selectable Details-view metadata columns (LIBRARY_WORKBOOK_UX_PLAN PR L,
// L0.56 "Details view supports selectable metadata columns"). A bounded,
// discoverable set — Name stays mandatory (it's the row's identity, not a
// metadata column); every other column is a user-visible toggle. The
// original seven (shipped with PR D/D2) default ON so an existing session's
// Details view renders unchanged until the user opens the picker; the three
// project-metadata columns this PR adds (sample/notes/group) default OFF —
// discoverable, not sprung on an already-familiar table.

import type { LibraryDetailsSortKey } from "./libraryDetails";

export type LibraryDetailsColumnKey = Exclude<LibraryDetailsSortKey, "manual" | "name">;

export interface LibraryDetailsColumnDef {
  key: LibraryDetailsColumnKey;
  label: string;
  className?: string;
  defaultVisible: boolean;
}

export const LIBRARY_DETAILS_COLUMNS: readonly LibraryDetailsColumnDef[] = [
  { key: "type", label: "Kind", defaultVisible: true },
  { key: "dataType", label: "Technique", className: "qzk-details-wide", defaultVisible: true },
  // One toggle and one saved key; the table shows it as Rows and Columns.
  { key: "dimensions", label: "Rows and columns", className: "qzk-details-medium", defaultVisible: true },
  { key: "modified", label: "Modified", className: "qzk-details-wide", defaultVisible: true },
  { key: "tags", label: "Tags", className: "qzk-details-wide", defaultVisible: true },
  { key: "location", label: "Folder", className: "qzk-details-wide", defaultVisible: true },
  { key: "source", label: "Source", className: "qzk-details-medium", defaultVisible: true },
  { key: "sample", label: "Sample", className: "qzk-details-wide", defaultVisible: false },
  { key: "notes", label: "Notes", className: "qzk-details-wide", defaultVisible: false },
  { key: "group", label: "Group", className: "qzk-details-medium", defaultVisible: false },
];

export function defaultVisibleDetailsColumns(): Set<LibraryDetailsColumnKey> {
  return new Set(LIBRARY_DETAILS_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key));
}

/** Same default set as `defaultVisibleDetailsColumns`, as an ORDERED array —
 *  the shape `.dwk` persistence (lib/workspace.ts) and the store round-trip,
 *  since a `Set`'s iteration order isn't a contract worth leaning on across a
 *  JSON boundary. */
export function defaultVisibleDetailsColumnKeys(): LibraryDetailsColumnKey[] {
  return LIBRARY_DETAILS_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key);
}
