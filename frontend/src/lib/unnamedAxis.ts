// An x column the file says nothing about: a header-less .xy imports as "Col1" with no unit.
// A tool that needs 2θ may then ASK the user; a named axis is taken at its word. Pure.

export const xAxisIsUnnamed = (axis: { xLabel: string; xUnit: string }): boolean =>
  axis.xUnit.trim() === "" && /^(col(umn)?[ _]?\d*|x)?$/i.test(axis.xLabel.trim());
