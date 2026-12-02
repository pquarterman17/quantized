// The TypeScript mirror of the backend's default map columns, against the shared wire fixture.
import { describe, expect, it } from "vitest";

import wire from "../../../tests/fixtures/wire/map_default_columns.json";
import { backendMapColumns } from "./mapBackendColumns";
import type { DataStruct } from "./types";

describe("backendMapColumns", () => {
  it.each(wire.cases.map((c) => [c.labels.join("-"), c] as const))("%s", (_name, c) => {
    const data = { time: [], values: [], labels: c.labels, units: c.labels.map(() => ""), metadata: c.metadata } as unknown as DataStruct;
    expect(backendMapColumns(data)).toEqual(c.expected);
  });
});
