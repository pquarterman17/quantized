/*
 * Helpers of the wave 52 "origin-names" specimens (tools/plot_corpus/names_w52.py).
 *
 * LabTalk can set a plot's symbol shape, but a plot that sits in a group takes its shape from
 * the group's increment list, so the specimens first ungroup the layer (GraphLayer::UngroupPlots,
 * the call qz_curve.c uses on a loaded copy). The specimen is a NEW graph of our own, never a
 * corpus project. A second helper dumps the leaves of a plot's (or layer's) format tree whose
 * path contains a string, to a file: the value Origin keeps for what LabTalk was told.
 * Read-only apart from the ungroup. Never calls plottreemapm. Loaded like qz_oracle.c (backslash
 * path, CRLF line endings).
 */
#include <Origin.h>

int qz_nm_ungroup(string gname, int il)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	return gl.UngroupPlots(-1) ? 1 : 0;
}

static void qz_nm_walk(TreeNode& trn, string strPath, string strKey, string& strOut)
{
	foreach (TreeNode ch in trn.Children)
	{
		string strP = strPath + "/" + ch.tagName;
		if (ch.Children.Count() > 0)
		{
			qz_nm_walk(ch, strP, strKey, strOut);
			continue;
		}
		if (strKey.GetLength() == 0 || strP.Find(strKey) >= 0)
		{
			string strV = ch.strVal;
			if (strV.GetLength() > 160) strV = strV.Left(160);
			strOut += strP + "=" + strV + "\n";
		}
	}
}

// ip >= 0: the format tree of data plot ip of layer il; ip < 0: the layer's own tree.
// Writes "path=value" lines whose path contains strKey ("" = all); returns the line count.
int qz_nm_dump(string gname, int il, int ip, string strKey, string strFile)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	Tree trFmt;
	if (ip < 0)
		trFmt = gl.GetFormat(FPB_ALL, FOB_ALL, TRUE, FALSE);
	else
	{
		int k = 0;
		bool bFound = false;
		foreach (DataPlot dp in gl.DataPlots)
		{
			if (k == ip)
			{
				trFmt = dp.GetFormat(FPB_ALL, FOB_ALL, TRUE, FALSE);
				bFound = true;
				break;
			}
			k++;
		}
		if (!bFound) return -5;
	}
	string strOut = "";
	qz_nm_walk(trFmt.Root, "", strKey, strOut);
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -4;
	f.WriteString(strOut);
	f.Close();
	return 1;
}
