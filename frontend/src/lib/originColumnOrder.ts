// Where Origin put each column of an imported worksheet (ledger F-570). The importer records
// `metadata.origin_column_order`: every held column's short name in Origin's left-to-right order. It is a
// VIEW over the same columns: a text column is not a channel, so its place is "after channel c", and no
// channel is renumbered (a saved workspace, `yKeys`, fit records and formulas hold channel numbers, and a
// book that is still pending is read again from the file by the current reader). Without the record, or
// for a name it does not list, the old layout stands: text columns after every channel.

function names(v: unknown): string[] | null {
  return Array.isArray(v) ? v.map(String) : null;
}

/** `cols` in Origin's order when the book recorded it (a stable sort; a column the record does not list
 *  goes last), else untouched. */
export function sortByOriginOrder<T extends { shortName: string }>(meta: Record<string, unknown> | undefined, cols: T[]): T[] {
  const order = names(meta?.["origin_column_order"]);
  if (!order || cols.length < 2) return cols;
  const at = (c: T) => {
    const i = order.indexOf(c.shortName);
    return i < 0 ? order.length : i;
  };
  return cols.map((c, k) => ({ c, k, i: at(c) })).sort((a, b) => a.i - b.i || a.k - b.k).map((e) => e.c);
}

/** The channel each text column (`textNames`, in display order) follows: -1 when X, or nothing, stands
 *  before it in Origin's order (it is drawn right after the pinned X); null when the book recorded no order
 *  or no channel names, so the caller keeps its layout. A name the record does not list follows the last
 *  channel, as before. */
export function originTextAnchors(meta: Record<string, unknown> | undefined, textNames: readonly string[], channelCount: number): number[] | null {
  const order = names(meta?.["origin_column_order"]);
  const channels = names(meta?.["origin_column_names"]);
  if (!order || !channels) return null;
  const channelOf = new Map(channels.map((n, c) => [n, c]));
  const xName = String(meta?.["x_column_name"] ?? "");
  return textNames.map((t) => {
    let i = order.indexOf(t);
    if (i < 0) return channelCount - 1;
    while (--i >= 0) {
      if (order[i] === xName && xName) return -1;
      const c = channelOf.get(order[i]);
      if (c !== undefined && c < channelCount) return c;
    }
    return -1;
  });
}
