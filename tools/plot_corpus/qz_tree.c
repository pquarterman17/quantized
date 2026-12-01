/*
 * Format-tree readback / write for the variant specimens
 * (tools/plot_corpus/variant_specimens.py).
 *
 * LabTalk exposes no property for a 2D waterfall's offsets, a plot's fill
 * pattern or a vector arrowhead. Origin's own Plot Details dialog reads them
 * from the object's FORMAT TREE (page_utils.c is_2DWaterfall_graph finds the
 * "Waterfall" node that way), so this file does the same: it dumps a layer's
 * (iplot < 0) or a data plot's tree as "path=string|number" lines, and sets one
 * node by its path and applies the tree back, which is what the dialog's OK
 * does. Loaded exactly like qz_oracle.c (backslash path, CRLF line endings).
 */
#include <Origin.h>

static void qz_dump(TreeNode& trn, string strPath, string& strOut)
{
	foreach (TreeNode ch in trn.Children)
	{
		string strP = strPath + "/" + ch.tagName;
		if (ch.Children.Count() == 0)
			strOut += strP + "=" + ch.strVal + "|" + ftoa(ch.dVal) + "\n";
		else
			qz_dump(ch, strP, strOut);
	}
}

static bool qz_get(string gname, int il, int ip, Tree& trFmt)
{
	GraphPage gp(gname);
	if (!gp) return false;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return false;
	if (ip < 0)
	{
		trFmt = gl.GetFormat(FPB_ALL, FOB_ALL, TRUE, FALSE, FPBEX_NONE, FOB2_NONE);
		return true;
	}
	DataPlot dp = gl.DataPlots(ip);
	if (!dp) return false;
	trFmt = dp.GetFormat(FPB_ALL, FOB_ALL, TRUE, FALSE);
	return true;
}

// Walk a "/"-separated path of tag names from the tree root, one level at a time
// (Tree::GetNode does not parse a path).
static TreeNode qz_walk(Tree& trFmt, string strPath)
{
	StringArray saTags;
	strPath.GetTokens(saTags, '/');
	TreeNode cur = trFmt.Root;
	for (int ii = 0; ii < saTags.GetSize(); ii++)
	{
		cur = cur.GetNode(saTags[ii]);
		if (!cur.IsValid()) break;
	}
	return cur;
}

// Dump the subtree whose path is strRoot ("" = the whole tree) to a file.
int qz_fmt_file(string gname, int il, int ip, string strRoot, string strFile)
{
	Tree trFmt;
	if (!qz_get(gname, il, ip, trFmt)) return -1;
	string strOut;
	if (strRoot.IsEmpty())
		qz_dump(trFmt.Root, "", strOut);
	else
	{
		TreeNode trn = qz_walk(trFmt, strRoot);
		if (!trn.IsValid()) return -2;
		qz_dump(trn, strRoot, strOut);
	}
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -3;
	f.WriteString(strOut);
	f.Close();
	return 0;
}

// One node's value as "string|number" (the same text qz_fmt_file writes).
string qz_fmt_get(string gname, int il, int ip, string strPath)
{
	Tree trFmt;
	if (!qz_get(gname, il, ip, trFmt)) return "ERR object";
	TreeNode trn = qz_walk(trFmt, strPath);
	if (!trn.IsValid()) return "ERR no node";
	return trn.strVal + "|" + ftoa(trn.dVal);
}

// Set one node (numeric when strVal is empty) and apply the tree back.
int qz_fmt_set(string gname, int il, int ip, string strPath, double dVal, string strVal)
{
	Tree trFmt;
	if (!qz_get(gname, il, ip, trFmt)) return -1;
	TreeNode trn = qz_walk(trFmt, strPath);
	if (!trn.IsValid()) return -2;
	if (strVal.IsEmpty())
		trn.dVal = dVal;
	else
		trn.strVal = strVal;
	GraphPage gp(gname);
	GraphLayer gl = gp.Layers(il);
	gl.UpdateThemeIDs(trFmt.Root);
	if (ip < 0)
		return gl.ApplyFormat(trFmt, TRUE, FALSE) ? 0 : -3;
	DataPlot dp = gl.DataPlots(ip);
	return dp.ApplyFormat(trFmt, TRUE, FALSE) ? 0 : -3;
}

// Names of every graphic object (legend, text, table...) of layer il, ";"-joined.
string qz_objects(string gname, int il)
{
	GraphPage gp(gname);
	if (!gp) return "ERR page";
	GraphLayer gl = gp.Layers(il);
	if (!gl) return "ERR layer";
	string strOut;
	foreach (GraphObject go in gl.GraphObjects)
		strOut += go.GetName() + ";";
	return strOut;
}
