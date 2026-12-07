/*
 * Plot-type readback for the histogram-bins oracle (tools/plot_corpus/hist_bins_oracle.py).
 * Lists every data plot's Origin plot-type id of one layer so the tool can tell a
 * histogram (219) layer from an XY one. Read-only. Loaded like qz_hist.c.
 */
#include <Origin.h>

// ";"-joined plot-type ids of layer il's data plots, in plot order ("ERR ..." on a bad page).
string qz_hl_types(string gname, int il)
{
	GraphPage gp(gname);
	if (!gp) return "ERR page";
	GraphLayer gl = gp.Layers(il);
	if (!gl) return "ERR layer";
	string strOut;
	foreach (DataPlot dp in gl.DataPlots)
		strOut += ftoa(dp.GetPlotType()) + ";";
	return strOut;
}
