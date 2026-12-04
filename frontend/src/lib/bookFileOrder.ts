// Which channel order a worksheet's numbers are in (ledger F-590). A release up to v0.46.0 kept an Origin
// sheet's numeric channels in the order the dataset records stand in the file; this one puts them in the
// sheet's order and stamps the book (`metadata.origin_channel_order === "sheet"`). A channel NUMBER is held by
// a saved workspace (`yKeys`, `errKeys`, fit records, formulas, a figure's column keys), and a book that is
// still a preview is read again from the file by the CURRENT reader, so a book without the stamp asks for
// the old order (`BookSource.fileOrder`, `POST /api/parsers/books/data`): the same numbers on the same curves.

/** True when `data` is an Origin sheet whose channels are in the file's record order: it lists two or more
 *  channels (one cannot be out of order) and carries no sheet-order stamp. */
export function inFileOrder(data: { metadata?: Record<string, unknown> }): boolean {
  const m = data.metadata;
  return Array.isArray(m?.["origin_column_names"]) && m["origin_column_names"].length > 1 && m["origin_channel_order"] !== "sheet";
}

/** Does reading `ds`'s book again, from a file whose book now lists `fresh` (its metadata), need the file's
 *  order? When `ds` holds the old order and the book now lists its channels in another one. */
export function needsFileOrder(ds: { metadata?: Record<string, unknown> }, fresh: Record<string, unknown> | undefined): boolean {
  return inFileOrder(ds) && JSON.stringify(ds.metadata?.["origin_column_names"]) !== JSON.stringify(fresh?.["origin_column_names"]);
}

/** F-781: a book read by this release carries `metadata.origin_dates` (io/origin_dates.py: which date columns turned into dates, which stayed
 *  day numbers). A saved preview WITHOUT it is from before: its view and its saved figure hold day numbers, so reading its book again asks for
 *  them (`BookSource.rawDates`, `raw_dates`). Only an Origin book can be one. */
export const beforeDates = (data: { metadata?: Record<string, unknown> }): boolean =>
  typeof data.metadata?.["origin_book"] === "string" && !data.metadata["origin_dates"];

/** Does reading `ds`'s book again, from a file whose book now lists `fresh`, change a date column? Only then the old numbers are asked for. */
export function needsRawDates(ds: { metadata?: Record<string, unknown> }, fresh: Record<string, unknown> | undefined): boolean {
  const rule = fresh?.["origin_dates"] as { converted?: unknown[] } | undefined;
  return beforeDates(ds) && !!rule?.converted?.length;
}
