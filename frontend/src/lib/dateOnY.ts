// A date or a time-of-day column on Y is refused, with the reason: its numbers are epoch seconds (or seconds since
// midnight), so drawn as a curve on a number axis it would be drawn WRONG, and the Y date axis itself does not exist yet.
// Used by the one place Y channels are chosen (`setYKeys`). Pure.

import { columnTimeKind, type KindSource } from "./columnKind";

/** `yKeys` without the date and time-of-day columns of `ds`, and one sentence per refused column. */
export function refuseTimeOnY(ds: (KindSource & { data: { labels: readonly string[] } }) | undefined, yKeys: readonly number[]): { keys: number[]; why: string[] } {
  const keys: number[] = [];
  const why: string[] = [];
  for (const c of yKeys) {
    const kind = ds ? columnTimeKind(ds, c)?.kind : undefined;
    if (kind === "date" || kind === "time") why.push(`"${ds?.data.labels[c]}" holds ${kind === "date" ? "dates" : "times of day"}, and there is no ${kind === "date" ? "date" : "time"} axis for Y yet: use it as X`);
    else keys.push(c);
  }
  return { keys, why };
}
