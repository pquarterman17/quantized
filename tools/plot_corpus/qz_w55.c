/*
 * Plot-group increment helpers for the group-record specimens (group_incr_w55.py).
 * Loaded exactly like qz_names.c (backslash path, CRLF).
 */
#include <Origin.h>

// Group plots nFrom..nTo of layer il. Returns 1 on success.
int qz_w55_group(string gname, int il, int nFrom, int nTo)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	return gl.GroupPlots(nFrom, nTo) ? 1 : 0;
}

static int qz_w55_parse(string strV, vector<int>& vn)
{
	StringArray sa;
	strV.GetTokens(sa, ',');
	for (int ii = 0; ii < sa.GetSize(); ii++)
		vn.Add(atoi(sa[ii]));
	return sa.GetSize();
}

// Write one of the group's integer arrays: strWhich "Nester", "Stretch" or "Subgroup"
// (strV "1,0,2": one int per entry). Returns 1 on success, <0 on error.
int qz_w55_arr(string gname, int il, string strWhich, string strV)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	GroupPlot gPlot = gl.Groups(0);
	if (!gPlot) return -4;
	vector<int> v;
	qz_w55_parse(strV, v);
	if (strWhich == "Nester") gPlot.Increment.Nester.nVals = v;
	else if (strWhich == "Stretch") gPlot.Increment.Stretch.nVals = v;
	else if (strWhich == "Subgroup") gPlot.Increment.Subgroup.nVals = v;
	else return -5;
	return 1;
}
