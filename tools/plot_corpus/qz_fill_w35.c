/*
 * Set ONE format-tree node of a data plot by a path of any depth, creating the nodes on the way
 * (qz_tree.c:qz_fmt_set only reaches nodes the plot already lists; the fill-above / fill-below
 * colour nodes exist only once the fill is on). Reads the plot's whole tree, sets the node,
 * applies the tree back as the Plot Details dialog's OK does (fill_between_w35.py). Loaded like
 * qz_names.c.
 */
#include <Origin.h>

static void qz_fill_add(TreeNode& parent, StringArray& sa, int idx, double dV)
{
	TreeNode ch = parent.GetNode(sa[idx]);
	if (!ch.IsValid())
		ch = parent.AddNode(sa[idx]);
	if (idx == sa.GetSize() - 1)
		ch.dVal = dV;
	else
		qz_fill_add(ch, sa, idx + 1, dV);
}

int qz_fill_set(string gname, int il, int ip, string strPath, double dV)
{
	GraphPage gp(gname);
	if (!gp) return -1;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -2;
	DataPlot dp = gl.DataPlots(ip);
	if (!dp) return -3;
	Tree tr;
	tr = dp.GetFormat(FPB_ALL, FOB_ALL, TRUE, FALSE);
	StringArray sa;
	strPath.GetTokens(sa, '/');
	qz_fill_add(tr.Root, sa, 0, dV);
	gl.UpdateThemeIDs(tr.Root);
	return dp.ApplyFormat(tr, TRUE, FALSE) ? 0 : -5;
}
