/*
 * Complex worksheet columns for the complex-column specimens (tools/plot_corpus/complex_columns.py).
 *
 * Origin's menu route (Column > Type > Complex) has no LabTalk property, so the column is made
 * the way Origin's own MATLAB import makes one (OriginLab/CMATFile.h): SetInternalDataType
 * (FSI_COMPLEX) on an empty column, then append a vector<complex>. The read-back is Origin's own
 * complex vector, read through the Column object, never through any file reader of ours.
 * Loaded with run.LoadOC("<backslash path>", 16) (origin_session.load_oc).
 */
#include <Origin.h>

// Make column `col` (1-based) of the worksheet `book` complex and fill it from columns `ire` and
// `iim` (1-based) of the worksheet `src`. Returns the number of rows appended.
int qz_cx_fill(string book, int col, string src, int ire, int iim)
{
	Worksheet wb(book);
	Worksheet ws(src);
	if (!wb || !ws) return -1;
	Column c(wb, col - 1);
	Column cr(ws, ire - 1);
	Column ci(ws, iim - 1);
	vector vr, vi;
	vr = cr.GetDataObject();
	vi = ci.GetDataObject();
	int n = vr.GetSize();
	vector<complex> vc(vr, vi);
	c.SetInternalDataType(FSI_COMPLEX);
	vectorbase& vb = c.GetDataObject();
	vb.SetSize(0);
	vb.Append(vc);
	return n;
}

// Origin's own value of one cell of a column: which 0 real part, 1 imaginary part.
// An empty cell gives NANUM. Returns -1 when the column is not complex.
double qz_cx_get(string book, int col, int row, int which)
{
	Worksheet wb(book);
	if (!wb) return -7;
	Column c(wb, col - 1);
	if (c.GetInternalDataType() != FSI_COMPLEX) return -1;
	vector<complex> vc;
	vectorbase& vb = c.GetDataObject();
	vc = vb;
	if (row < 1 || row > vc.GetSize()) return -2;
	complex z = vc[row - 1];
	return which == 0 ? z.m_re : z.m_im;
}

int qz_cx_type(string book, int col)
{
	Worksheet wb(book);
	if (!wb) return -7;
	Column c(wb, col - 1);
	return c.GetInternalDataType();
}

int qz_cx_rows(string book, int col)
{
	Worksheet wb(book);
	if (!wb) return -7;
	Column c(wb, col - 1);
	vectorbase& vb = c.GetDataObject();
	return vb.GetSize();
}

// A loose dataset (``CS_1``, no worksheet): its internal type, then one cell's part. -1 = not
// complex, -7 = no such dataset. Used to read back the corpus' own complex datasets.
double qz_cxd_get(string name, int row, int which)
{
	Dataset ds;
	if (!ds.Attach(name)) return -7;
	if (ds.GetInternalDataType() != FSI_COMPLEX) return -1;
	vector<complex> vc;
	vc = ds;
	if (row < 1 || row > vc.GetSize()) return -2;
	complex z = vc[row - 1];
	return which == 0 ? z.m_re : z.m_im;
}
