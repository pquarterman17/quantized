/*
 * Every data plot of every graph page of the open project (tools/plot_corpus/curve_census_oracle.py).
 *
 * One line per layer and per plot, tab separated:
 *
 *     @L page layer shown xfrom xto yfrom yto plots
 *     @P page layer plot type shown dataset points inside x0 y0 xn yn ranges
 *
 * `shown` is the Show Data box of a layer and DataPlot::IsShow of a plot (a plot list also holds hidden plots, ledger F-044). `points` counts the
 * drawn points whose x and y are both numbers (at most about 500 of a column, evenly spread, are looked at),
 * `inside` those within the layer's own limits; x0..yn are the first and last of them. `ranges` names the plot's columns as `role=[Book]Sheet!Column`, joined
 * with `;` (role X, Y, Z, ED ...).
 *
 * Read-only; loaded like qz_oracle.c (backslash path, CRLF line endings). Never calls plottreemapm.
 * Returns the number of graph pages (<0: error).
 */
#include <Origin.h>

static string qz_num(double v)
{
	if (is_missing_value(v)) return "--";
	return ftoa(v, "*12");
}

static bool qz_between(double v, double a, double b)
{
	double lo = min(a, b), hi = max(a, b), pad = 1e-9 * (hi - lo);
	return v >= lo - pad && v <= hi + pad;
}

static string qz_ranges(DataPlot& dp)
{
	string strOut;
	DataRange dr;
	if (!dp.GetDataRange(dr)) return "";
	int nr = dr.GetNumRanges();
	for (int k = 0; k < nr; k++)
	{
		int r1, c1, r2, c2;
		Datasheet ds;
		string strRole;
		if (!dr.GetRange(k, r1, c1, r2, c2, ds, &strRole) || !ds) continue;
		string strBook, strSheet, strCol;
		Page pg = ds.GetPage();
		pg.GetName(strBook);
		ds.GetName(strSheet);
		strCol = "#" + ftoa(c1);
		Worksheet wks;
		wks = ds;
		if (wks && c1 >= 0 && c1 < wks.GetNumCols()) wks.Columns(c1).GetName(strCol);
		strOut += strRole + "=[" + strBook + "]" + strSheet + "!" + strCol + ";";
	}
	return strOut;
}

int qz_curves_all(string strFile)
{
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -3;
	int ng = 0;
	foreach (GraphPage gp in Project.GraphPages)
	{
		int il = 0;
		string strPage = gp.GetName();
		foreach (GraphLayer gl in gp.Layers)
		{
			double xa = gl.X.From, xb = gl.X.To, ya = gl.Y.From, yb = gl.Y.To;
			f.WriteString("@L\t" + strPage + "\t" + ftoa(il) + "\t" + ftoa(gl.IsShow(LAYER_CHECK_SHOW_DATA)) + "\t" + qz_num(xa) + "\t"
				+ qz_num(xb) + "\t" + qz_num(ya) + "\t" + qz_num(yb) + "\t" + ftoa(gl.DataPlots.Count()));
			int ip = 0;
			foreach (DataPlot dp in gl.DataPlots)
			{
				vector vx, vy;
				int n = 0, nin = 0, i0 = -1, i1 = -1;
				if (dp.GetDataPoints(0, -1, vx, vy))
				{
					int m = min(vx.GetSize(), vy.GetSize());
					int step = 1 + m / 500; // a long column is sampled: this loop is interpreted
					for (int i = 0; i < m; i += step)
					{
						if (is_missing_value(vx[i]) || is_missing_value(vy[i])) continue;
						if (i0 < 0) i0 = i;
						i1 = i;
						n++;
						if (qz_between(vx[i], xa, xb) && qz_between(vy[i], ya, yb)) nin++;
					}
				}
				string strEnds = "\t\t\t";
				if (i0 >= 0) strEnds = qz_num(vx[i0]) + "\t" + qz_num(vy[i0]) + "\t" + qz_num(vx[i1]) + "\t" + qz_num(vy[i1]);
				f.WriteString("@P\t" + strPage + "\t" + ftoa(il) + "\t" + ftoa(ip) + "\t" + ftoa(dp.GetPlotType()) + "\t"
					+ ftoa(dp.IsShow()) + "\t" + dp.GetDatasetName() + "\t" + ftoa(n) + "\t" + ftoa(nin) + "\t" + strEnds
					+ "\t" + qz_ranges(dp));
				ip++;
			}
			il++;
		}
		ng++;
	}
	f.Close();
	return ng;
}
