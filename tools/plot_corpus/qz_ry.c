/*
 * Which Y axis a plot is drawn against, for the stat-right-y oracle (tools/plot_corpus/stat_right_y_oracle.py).
 *
 * A stat layer (box, violin, strip) can draw some plots against a RIGHT-hand Y axis with its own range. Plot
 * Details writes the assignment through DataPlot::SetAttachedAxis (graph.h) and the layer's right range through
 * the format nodes Axes/Y/IndividualRescale, Axes/Y/Scale2/From and /To (qz_w27.c writes those). This file reads
 * and writes the assignment itself; 0 is the left axis, 1 the right. Loaded like qz_box.c (backslash path, CRLF).
 */
#include <Origin.h>

// Attach plot ip of layer il to axis nAxis (0 left, 1 right); returns the axis it now reports, <0 on a bad page.
int qz_ry_set(string gname, int il, int ip, int nAxis)
{
	GraphPage gp(gname);
	if (!gp) return -1;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -2;
	DataPlot dp = gl.DataPlots(ip);
	if (!dp) return -3;
	dp.SetAttachedAxis(nAxis);
	return dp.GetAttachedAxis(true);
}

// The axis plot ip of layer il is drawn against (the actual one when bActual), <0 on a bad page.
int qz_ry_get(string gname, int il, int ip, int bActual)
{
	GraphPage gp(gname);
	if (!gp) return -1;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -2;
	DataPlot dp = gl.DataPlots(ip);
	if (!dp) return -3;
	return dp.GetAttachedAxis(bActual);
}

// One line per data plot of layer il to strFile: "<index> <plot type> <attached axis>"; returns the plot count.
int qz_ry_layer(string gname, int il, string strFile)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -4;
	int ip = 0;
	foreach (DataPlot dp in gl.DataPlots)
	{
		string strLine;
		strLine.Format("%d %d %d\n", ip, dp.GetPlotType(), dp.GetAttachedAxis(true));
		f.WriteString(strLine);
		ip++;
	}
	f.Close();
	return ip;
}
