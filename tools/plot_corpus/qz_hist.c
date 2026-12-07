/*
 * Histogram-layer readback / write for the hist_layer specimens
 * (tools/plot_corpus/variant_specimens.py). A histogram LAYER keeps its bin
 * begin / end / size, AutoBin and DataHeight (normalisation) in the layer's
 * Histogram node, which is NOT part of the format tree qz_tree.c dumps. Writing the
 * node directly does not stick (the property returns a copy); the way that does is
 * Origin's own (StatsOpBase.h): build a Tree, UpdateThemeIDs, ApplyFormat.
 * Loaded exactly like qz_tree.c.
 */
#include <Origin.h>

static void qzh_dump(TreeNode& trn, string strPath, string& strOut)
{
	foreach (TreeNode ch in trn.Children)
	{
		string strP = strPath + "/" + ch.tagName;
		if (ch.Children.Count() == 0)
			strOut += strP + "=" + ch.strVal + "|" + ftoa(ch.dVal) + "\n";
		else
			qzh_dump(ch, strP, strOut);
	}
}

// Dump the layer's whole Histogram node as "/tag=string|number" lines.
int qz_lhist_file(string gname, int il, string strFile)
{
	GraphPage gp(gname);
	if (!gp) return -1;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -1;
	TreeNode trH;
	trH = gl.Histogram;
	if (!trH.IsValid()) return -2;
	string strOut;
	qzh_dump(trH, "", strOut);
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -3;
	f.WriteString(strOut);
	f.Close();
	return 0;
}

// Set tags under the layer's Histogram node ("Tag=value,Tag=value", numeric) the way
// Origin's own Stats code does (StatsOpBase.h): a Tree, UpdateThemeIDs, ApplyFormat.
int qz_lhist_apply(string gname, int il, string strPairs)
{
	GraphPage gp(gname);
	if (!gp) return -1;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -1;
	Tree tr;
	StringArray saPairs;
	strPairs.GetTokens(saPairs, ',');
	for (int ii = 0; ii < saPairs.GetSize(); ii++)
	{
		string strTag = saPairs[ii].GetToken(0, '=');
		double dVal = atof(saPairs[ii].GetToken(1, '='));
		TreeNode trn = tr.Root.Histogram.AddNode(strTag);
		trn.dVal = dVal;
	}
	if (gl.UpdateThemeIDs(tr.Root) != 0) return -4;
	return gl.ApplyFormat(tr, true, true) ? 0 : -3;
}

// One Histogram-node value (NANUM when missing).
double qz_lhist_get(string gname, int il, string strTag)
{
	GraphPage gp(gname);
	if (!gp) return NANUM;
	TreeNode trH;
	trH = gp.Layers(il).Histogram;
	TreeNode trn = trH.GetNode(strTag);
	if (!trn.IsValid()) return NANUM;
	return trn.dVal;
}
