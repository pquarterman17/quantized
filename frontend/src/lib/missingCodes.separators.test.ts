import { describe, expect, it } from "vitest";
import { describeCodes, parseCodes } from "./missingCodes";

describe("the separators of the missing-value code field", () => {
  it("reads 99,999 as one number with a thousands comma", () => {
    expect(parseCodes("99,999").codes).toEqual([99999]);
  });
  it("reads a comma and a space as the list separator", () => {
    expect(parseCodes("99, 999").codes).toEqual([99, 999]);
  });
  it("splits a piece that is not one number, and a semicolon always", () => {
    expect(parseCodes("-9999,NA").codes).toEqual([-9999, "NA"]);
    expect(parseCodes("99;999").codes).toEqual([99, 999]);
    expect(parseCodes("-9999,-999").codes).toEqual([-9999, -999]);
  });
  it("describes what was read", () => {
    expect(describeCodes([99999, "NA"])).toBe('99999, "NA"');
  });
});
