/** A multi-selection drag's ids (a JSON array in WORKBOOK_DND, useRowDrag.tsx),
 *  or null for a single workbook id. */
export function idList(raw: string): string[] | null {
  if (!raw.startsWith("[")) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : null;
  } catch {
    return null;
  }
}
