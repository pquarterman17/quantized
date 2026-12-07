// The row order of an imported legend (F-872): Origin lists a legend's rows in the order its text names them (`\l(3)` first lists plot 3
// first), the importer hands that up as `legend_order` (0-based plots), and the legend look's own `order` (channels) is what both the
// screen's legend and the export's `rows` already read. Anything that does not resolve (a plot with no channel) leaves the plot order:
// never half of an order.
import type { OriginFigure } from "./originFigureTypes";

export function originLegendOrder(fig: Pick<OriginFigure, "legend_order">, curveChannels: Record<number, number> | undefined): number[] | undefined {
  const order = fig.legend_order;
  if (!order?.length || !curveChannels) return undefined;
  const channels = order.map((p) => curveChannels[p]);
  return channels.every((c) => c !== undefined) ? (channels as number[]) : undefined;
}
