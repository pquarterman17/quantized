/*
 * Generic format-node writer for the wave 27 specimens (hist_layout_w27.py, bar_overlap_w27.py).
 * Like qz_hist.c:qz_lhist_apply (a Tree, UpdateThemeIDs, ApplyFormat) but for ANY path:
 * "Stack/Offset", "Groups/All/Spacing/Overlap". mode 0 roots the path at the tree root, mode 1
 * under Page/Layers/All, as GetFormat names its nodes. il >= 0 applies to layer il (its own
 * format tree), ip >= 0 additionally applies to data plot ip of that layer. Returns 0 on success.
 * Loaded exactly like qz_names.c (backslash path, CRLF).
 */
#include <Origin.h>

int qz_w27_apply(string gname, int il, int ip, string strPath, double dV, int mode, int stage = 99, string strS = "")
{
	GraphPage gp(gname);
	if (!gp) return -1;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -2;
	if (stage == 1) return 11;
	Tree tr;
	if (stage == 2) return 12;
	if (mode == 1) strPath = "Page/Layers/All/" + strPath;
	StringArray sa;
	strPath.GetTokens(sa, '/');
	int nt = sa.GetSize();
	TreeNode t1 = tr.Root.AddNode(sa[0]);
	if (nt == 1) { t1.dVal = dV; if (strS.GetLength() > 0) t1.strVal = strS; }
	if (nt >= 2)
	{
		TreeNode t2 = t1.AddNode(sa[1]);
		if (nt == 2) { t2.dVal = dV; if (strS.GetLength() > 0) t2.strVal = strS; }
		if (nt >= 3)
		{
			TreeNode t3 = t2.AddNode(sa[2]);
			if (nt == 3) { t3.dVal = dV; if (strS.GetLength() > 0) t3.strVal = strS; }
			if (nt >= 4)
			{
				TreeNode t4 = t3.AddNode(sa[3]);
				if (nt == 4) { t4.dVal = dV; if (strS.GetLength() > 0) t4.strVal = strS; }
				if (nt >= 5)
				{
					TreeNode t5 = t4.AddNode(sa[4]);
					t5.dVal = dV;
					if (strS.GetLength() > 0) t5.strVal = strS;
				}
			}
		}
	}
	if (stage == 4) return 14;
	if (ip < 0)
	{
		if (gl.UpdateThemeIDs(tr.Root) != 0) return -4;
		return gl.ApplyFormat(tr, true, true) ? 0 : -3;
	}
	int k = 0;
	foreach (DataPlot dp in gl.DataPlots)
	{
		if (k == ip)
		{
			if (dp.UpdateThemeIDs(tr.Root) != 0) return -5;
			return dp.ApplyFormat(tr, true, true) ? 0 : -6;
		}
		k++;
	}
	return -7;
}

