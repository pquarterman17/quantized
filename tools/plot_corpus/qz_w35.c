/*
 * Plot-group helpers for the multi-column histogram layout specimens (hist_side_w35.py).
 * Loaded exactly like qz_names.c (backslash path, CRLF).
 */
#include <Origin.h>

// Group plots nFrom..nTo of layer il (GraphLayer::GroupPlots). Returns 1 on success.
int qz_w35_group(string gname, int il, int nFrom, int nTo)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	return gl.GroupPlots(nFrom, nTo) ? 1 : 0;
}

// Ungroup every plot of layer il. Returns 1 on success.
int qz_w35_ungroup(string gname, int il)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	return gl.UngroupPlots(-1) ? 1 : 0;
}

// Set the group's Increment lists of layer il: strNester = "0,1" (property ids, "" leaves it),
// strStretch = "1,1,0" (one stretch mode per property, "" leaves it). Returns 1 on success.
int qz_w35_incr(string gname, int il, string strNester, string strStretch)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	GroupPlot gPlot = gl.Groups(0);
	if (!gPlot) return -4;
	if (strNester.GetLength() > 0)
	{
		vector<int> vn;
		StringArray sa;
		strNester.GetTokens(sa, ',');
		for (int ii = 0; ii < sa.GetSize(); ii++)
			vn.Add(atoi(sa[ii]));
		gPlot.Increment.Nester.nVals = vn;
	}
	if (strStretch.GetLength() > 0)
	{
		vector<int> vs;
		StringArray sb;
		strStretch.GetTokens(sb, ',');
		for (int ii = 0; ii < sb.GetSize(); ii++)
			vs.Add(atoi(sb[ii]));
		gPlot.Increment.Stretch.nVals = vs;
	}
	return 1;
}
