/*
 * Per-plot box NUMBERS read from Origin for the box-rules oracle (tools/plot_corpus/box_numbers_oracle.py).
 *
 * For every data plot of layer il of graph page gname this writes, to strFile, one block
 *
 *     #plot <index> <number of finite values>
 *     S <mean> <sd> <sem> <min> <max>                 Origin's own summary statistics
 *     P<m> <p1> <p5> <p10> <p25> <p50> <p75> <p90> <p95> <p99>   Origin's own percentiles, m = 0..4
 *     V <the finite Y values, in plotted order>
 *
 * The percentiles are ocmath_percentiles with Origin's five interpolation methods (stats_types.h: 0 EDF
 * averaged, 1 nearest, 2 EDF, 3 weighted (n+1)p, 4 weighted np); the plot's own choice is its
 * Computation/Interpolate leaf (-1: the project's). Read-only; loaded like qz_box.c.
 */
#include <Origin.h>

static string qz_bxd_num(double d)
{
	string s;
	s.Format("%.17g", d);
	return s;
}

int qz_bxd_file(string gname, int il, string strFile)
{
	GraphPage gp(gname);
	if (!gp) return -2;
	GraphLayer gl = gp.Layers(il);
	if (!gl) return -3;
	stdioFile f;
	if (!f.Open(strFile, file::modeCreate | file::modeWrite)) return -4;
	vector<double> vp;
	vp.Add(1); vp.Add(5); vp.Add(10); vp.Add(25); vp.Add(50); vp.Add(75); vp.Add(90); vp.Add(95); vp.Add(99);
	int ip = 0;
	foreach (DataPlot dp in gl.DataPlots)
	{
		vector<double> vx, vy, vf;
		dp.GetDataPoints(0, -1, vx, vy);
		for (int ka = 0; ka < vy.GetSize(); ka++)
			if (!is_missing_value(vy[ka]))
				vf.Add(vy[ka]);
		string strOut = "#plot " + ftoa(ip) + " " + ftoa(vf.GetSize()) + "\n";
		if (vf.GetSize() > 0)
		{
			int nn;
			double mean, sd, sem;
			ocmath_basic_summary_stats(vf.GetSize(), vf, &nn, &mean, &sd, &sem);
			double dMin = vf[0];
			double dMax = vf[0];
			for (int kb = 1; kb < vf.GetSize(); kb++)
			{
				if (vf[kb] < dMin) dMin = vf[kb];
				if (vf[kb] > dMax) dMax = vf[kb];
			}
			strOut += "S " + qz_bxd_num(mean) + " " + qz_bxd_num(sd) + " " + qz_bxd_num(sem) + " " + qz_bxd_num(dMin) + " " + qz_bxd_num(dMax) + "\n";
			for (int m = 0; m <= 4; m++)
			{
				vector<double> vr;
				vr.SetSize(vp.GetSize());
				string strP = "P" + ftoa(m);
				if (ocmath_percentiles(vf, vf.GetSize(), vp, vp.GetSize(), vr, m) == 0)
					for (int kc = 0; kc < vr.GetSize(); kc++)
						strP += " " + qz_bxd_num(vr[kc]);
				strOut += strP + "\n";
			}
			string strV = "V";
			for (int kd = 0; kd < vf.GetSize(); kd++)
				strV += " " + qz_bxd_num(vf[kd]);
			strOut += strV + "\n";
		}
		f.WriteString(strOut);
		ip++;
	}
	f.Close();
	return ip;
}
