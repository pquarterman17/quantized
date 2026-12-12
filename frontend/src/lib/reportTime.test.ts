import { describe, expect, it } from "vitest";

import { formatReportCreated } from "./reportTime";

describe("formatReportCreated", () => {
  it("shows the stored UTC stamp as local date and time", () => {
    const d = new Date("2026-12-12T21:03:00+00:00");
    const p = (n: number) => String(n).padStart(2, "0");
    expect(formatReportCreated("2026-12-12T21:03:00+00:00")).toBe(
      `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`,
    );
  });
  it("leaves an unparseable stamp as stored", () => {
    expect(formatReportCreated("sometime")).toBe("sometime");
  });
});
