/*
 * Per-plot style readback for the curve-style oracle (tools/plot_corpus/curve_style_oracle.py).
 *
 * LabTalk reports a plot's line width, symbol kind and size, but not its symbol transparency, its
 * symbol-skip ("every n-th point") settings, its line style or whether it sits in a group, and it
 * reports a GROUP's colour for every member. Origin's own Plot Details dialog reads those from the
 * plot's FORMAT TREE (DataPlot::GetFormat), so this file dumps the style-relevant leaves of that
 * tree, one block per data plot of a layer, to a file:
 *
 *     #plot <index> <plot type id> <hidden 0/1>
 *     <path relative to /Page/Layers/All/>=<string value>      (one leaf per line)
 *
 * Kept: every /Global/ leaf whose value is short (the long ones are colour and shape LISTS), every
 * /Symbol/ leaf (not the font), every display-control leaf (skip points, start, count) and the
 * line/symbol order and group-increment leaves. Read-only; loaded like qz_oracle.c (backslash
 * path, CRLF line endings). Never calls plottreemapm.
 */
#include <Origin.h>

static bool qz_cs_keep(string strP, string strV)
{
	if (strP.Find("/Global/") == 0)
		return strV.GetLength() <= 80 || (strP.Find("List") >= 0 && strV.GetLength() <= 600);
	// the group's increment settings and its own colour / style lists (wave 47, group-members)
	if (strP.Find("/Groups/All/Increment/") >= 0 && strV.GetLength() <= 300)
		return true;
	if (strP.Find("/Groups/All/Line/ColorListValues") >= 0 && strV.GetLength() <= 600)
		return true;
	if (strP.Find("/Font/") >= 0)
		return false;
	// a bar group's spacing (Gap, Overlap, Width, ...: numbers; wave 26, origin-decodes)
	if (strP.Find("/Groups/All/Spacing/") >= 0 && strV.GetLength() <= 40)
		return true;
	if (strP.Find("/Symbol/") >= 0 && strP.Find("/Centroid/") < 0)
		return true;
	if (strP.Find("/DisplCtrl/") >= 0)
		return true;
	if (strP.Find("/Line/LineSymbolOrder") >= 0 || strP.Find("/Line/ConnectBySubset") >= 0)
		return true;
	if (strP.Find("/Increment/Nested") >= 0 && strV.GetLength() <= 80)
		return true;
	if (strP.Find("/Panel/Increment") >= 0)
		return true;
	// the plot's own offsets live in the group's lists (X, Y, XScaler, YScaler: base64 f64 arrays)
	if (strP.Find("/Groups/All/Offset/") >= 0)
		return true;
	return false;
}

// The layer-level leaves that can move a curve: the stack settings and the waterfall offsets.
static bool qz_cs_keep_layer(string strP, string strV)
{
	if (strV.GetLength() > 200)
		return false;
	return strP.Find("/Stack/") >= 0 || strP.Find("/Waterfall/") >= 0;
}

static void qz_cs_walk(TreeNode& trn, string strPath, string& strOut)
{
	foreach (TreeNode ch in trn.Children)
	{
		string strP = strPath + "/" + ch.tagName;
		if (ch.Children.Count() > 0)
		{
			qz_cs_walk(ch, strP, strOut);
			continue;
		}
		if (qz_cs_keep(strP, ch.strVal))
			strOut += strP + "=" + ch.strVal + "\n";
	}
}

static void qz_cs_walk_layer(TreeNode& trn, string strPath, string& strOut)
{
	foreach (TreeNode ch in trn.Children)
	{
		string strP = strPath + "/" + ch.tagName;
		if (ch.Children.Count() > 0)
		{
			qz_cs_walk_layer(ch, strP, strOut);
			continue;
		}
		if (qz_cs_keep_layer(strP, ch.strVal))
			strOut += strP + "=" + ch.strVal + "\n";
	}
}

// Dumps every data plot of layer il of graph gname to strFile; returns the plot count (<0: error).
int qz_cs_file(string gname, int il, string strFile)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -4;
	int ip = 0;
	string strLayer = "#layer\n";
	Tree trLay;
	trLay = gl.GetFormat(FPB_ALL, FOB_ALL, TRUE, FALSE);
	qz_cs_walk_layer(trLay.Root, "", strLayer);
	f.WriteString(strLayer);
	foreach (DataPlot dp in gl.DataPlots)
	{
		Tree trFmt;
		trFmt = dp.GetFormat(FPB_ALL, FOB_ALL, TRUE, FALSE);
		string strOut = "#plot " + ftoa(ip) + " " + ftoa(dp.GetPlotType()) + "\n";
		qz_cs_walk(trFmt.Root, "", strOut);
		f.WriteString(strOut);
		ip++;
	}
	f.Close();
	return ip;
}

// Ungroups every plot group of layer il of graph gname IN MEMORY (the caller loaded a copy and
// never saves it). Each member keeps the look the group gave it, so LabTalk ``get %C -c`` and the
// format tree of the ungrouped plot then read the member's OWN drawn colour, dash, shape and size
// (a grouped plot reports its group's). Returns 1 done, 0 refused, <0 error.
int qz_cs_ungroup(string gname, int il)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	return gl.UngroupPlots(-1) ? 1 : 0;
}
