// The small mark on the header of an imported Origin column that holds day numbers (or fractions of a day) and has not
// been turned into a date or a time: the numbers are Origin's, and nothing converts them by itself.

import { DAY_NUMBER_MARK, type originNumberUnit } from "../../../lib/originColumnHint";

export default function DayNumberMark({ unit }: { unit: NonNullable<ReturnType<typeof originNumberUnit>> }) {
  const m = DAY_NUMBER_MARK[unit];
  return <span className="qzk-daynum-mark" title={m.title} aria-label={m.text}>{m.text}</span>;
}
