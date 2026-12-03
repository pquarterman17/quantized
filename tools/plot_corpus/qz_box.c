/*
 * Per-plot BOX settings readback for the box-settings oracle (tools/plot_corpus/box_settings_oracle.py).
 *
 * A box chart's look (box range, whisker rule, outliers, mean marker, colours) is stored in the
 * plot's FORMAT TREE (DataPlot::GetFormat), the tree Origin's Plot Details dialog reads. LabTalk
 * does not report these. This file dumps the leaves of every data plot of a layer whose plot type
 * is the box family (206) to a file, one block per plot:
 *
 *     #plot <index> <plot type id>
 *     <path relative to /Page/Layers/All/>=<string value>      (one leaf per line)
 *
 * mode 0: only the leaves under the box-family subtrees the oracle judges (Box, Whisker, Percentile,
 *         Outlier, Mean, Median, Notch, DataPoints, Violin, Symbol, Global colour leaves, Groups);
 * mode 1: EVERY leaf (a probe, to find the node names; values cut at 200 characters).
 * Read-only; loaded like qz_oracle.c (backslash path, CRLF line endings). Never calls plottreemapm.
 */
#include <Origin.h>

static bool qz_bx_keep(string strP, string strV, int nMode)
{
	if (strV.GetLength() > 200)
		return false;
	if (nMode == 1)
		return true;
	if (strP.Find("/Font/") >= 0)
		return false;
	if (strP.Find("/Groups/") >= 0 && strV.GetLength() > 80)
		return false;
	return true;
}

static void qz_bx_walk(TreeNode& trn, string strPath, string& strOut, int nMode)
{
	foreach (TreeNode ch in trn.Children)
	{
		string strP = strPath + "/" + ch.tagName;
		if (ch.Children.Count() > 0)
		{
			qz_bx_walk(ch, strP, strOut, nMode);
			continue;
		}
		if (qz_bx_keep(strP, ch.strVal, nMode))
			strOut += strP + "=" + ch.strVal + "\n";
	}
}

// Dumps every data plot of layer il of graph gname to strFile; returns the plot count (<0: error).
int qz_bx_file(string gname, int il, string strFile, int nMode, int bA, int bB)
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
		Tree trFmt;
		trFmt = dp.GetFormat(FPB_ALL, FOB_ALL, bA, bB);
		string strOut = "#plot " + ftoa(ip) + " " + ftoa(dp.GetPlotType()) + "\n";
		qz_bx_walk(trFmt.Root, "", strOut, nMode);
		f.WriteString(strOut);
		ip++;
	}
	f.Close();
	return ip;
}

// Dumps the LAYER's own format tree (every leaf, values cut at 200 characters); returns the leaf count.
int qz_bx_layer(string gname, int il, string strFile, int bA, int bB)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -4;
	Tree trFmt;
	trFmt = gl.GetFormat(FPB_ALL, FOB_ALL, bA, bB);
	string strOut = "#layer\n";
	qz_bx_walk(trFmt.Root, "", strOut, 1);
	f.WriteString(strOut);
	f.Close();
	return 1;
}

// Origin's own percentile (0..100) of a dataset, by Origin's interpolation method nMethod
// (stats_types.h: 0 EDF averaged, 1 nearest, 2 EDF, 3 weighted average at (n+1)p, 4 at np,
// 5 Tukey hinges). A negative nMethod uses the PROJECT's setting. NANUM when it fails.
double qz_pct(string strDataset, double dPct, int nMethod)
{
	Dataset ds(strDataset);
	if (!ds) return NANUM;
	vector<double> vd;
	vd = ds;
	vector<double> vp, vr;
	vp.Add(dPct);
	vr.SetSize(1);
	if (nMethod < 0)
		nMethod = Project.Settings.GetPercentileInterpolateMethod();
	if (ocmath_percentiles(vd, vd.GetSize(), vp, 1, vr, nMethod) != 0) return NANUM;
	return vr[0];
}

// The project's default percentile method.
int qz_pct_default()
{
	return Project.Settings.GetPercentileInterpolateMethod();
}
