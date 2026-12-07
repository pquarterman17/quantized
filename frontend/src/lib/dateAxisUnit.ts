// A date or time-of-day axis reads its curves as dates / clock times, so the importers' raw "s" is no unit of its ticks: its
// automatic title drops it. ONE rule for Y1, Y2 and Y3+ (X does the same in `buildOpts`); the export's `y_title_series` agrees.

/** `series` as an axis title reads them: on a date or clock axis (`dated`) a raw "s" unit is dropped. */
export function bareSecondsUnit<T extends { unit: string }>(dated: unknown, series: T): T {
  return dated && series.unit === "s" ? { ...series, unit: "" } : series;
}
