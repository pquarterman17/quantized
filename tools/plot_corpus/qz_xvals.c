/*
 * The X values a data plot draws against, read from Origin itself (tools/plot_corpus/plot_xvals_oracle.py).
 *
 * A plot whose X is "Row Numbers" (record X id 0) has no X column to read: LabTalk reports the
 * virtual dataset "_A" and nothing in it. DataPlot::GetDataPoints returns the (x, y) points the
 * plot DRAWS, so this writes the point count and the first and last X values of plot ip of layer il
 * of graph gname:
 *
 *     n=<count>
 *     x0=<first x>  x1=<second x>  xn=<last x>  y0=<first y>
 *
 * Read-only; loaded like qz_oracle.c (backslash path, CRLF line endings). Never calls plottreemapm.
 * Returns the number of points (<0: error).
 */
#include <Origin.h>

int qz_xv_file(string gname, int il, int ip, string strFile)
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
	string strOut = "n=" + ftoa(n) + "\n";
	if (n > 0)
	{
		strOut += "x0=" + ftoa(vx[0]) + "\n";
		strOut += "x1=" + ftoa(n > 1 ? vx[1] : vx[0]) + "\n";
		strOut += "xn=" + ftoa(vx[n - 1]) + "\n";
		strOut += "y0=" + ftoa(vy[0]) + "\n";
	}
	f.WriteString(strOut);
	f.Close();
	return n;
}
