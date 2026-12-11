/*
 * Every (x, y) point a data plot draws, read from Origin itself
 * (tools/plot_corpus/ordinal_ids_oracle.py).
 *
 * Like qz_xvals.c (DataPlot::GetDataPoints: the points the plot DRAWS), but writes ALL of them,
 * one "x<TAB>y" line each, so a decoded column can be compared value by value:
 *
 *     qz_xy_file(graph name, layer index, plot index, output file)
 *
 * Read-only; loaded like qz_oracle.c (backslash path, CRLF line endings). Returns the number of
 * points (<0: error). Never calls plottreemapm.
 */
#include <Origin.h>

int qz_xy_file(string gname, int il, int ip, string strFile)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	DataPlot dp = gl.DataPlots(ip);
	if (!dp) return -4;
	vector vx, vy;
	if (!dp.GetDataPoints(0, -1, vx, vy)) return -5;
	int n = vx.GetSize();
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -6;
	for (int i = 0; i < n; i++)
	{
		string strLine = ftoa(vx[i], "*15") + "\t" + ftoa(vy[i], "*15") + "\n";
		f.WriteString(strLine);
	}
	f.Close();
	return n;
}
