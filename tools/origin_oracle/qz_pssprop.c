/*
 * Proportion power and sample size, called straight into Origin's own routines.
 *
 * Why Origin C: PSS_proportionTest1 / PSS_proportionTest2 are <LabTalk>0</LabTalk>
 * (menu-only) and, unlike the t-test and ANOVA siblings, call no ocmath_* function.
 * Their bodies build a PssProportionTestReportHelper whose CalcPower /
 * CalcSampleSize (OriginLab\report_utils.c) call the plain functions used below,
 * with the argument order the helper uses. These wrappers skip the helper's
 * report, which is what an earlier wrapper constructing it could not compile.
 *
 * Input book (the harness writes it): column 1 = hypothetical sample sizes,
 * column 2 = hypothetical powers, sheet 1 (the power_grid layout). Each call
 * appends result columns named "<tag> <what>".
 *
 * qz_pss_prop(kind 1 one-sample, 2 two-sample; pnull = null proportion (group 1);
 * palt = alternative (group 2); tail 0 two-sided, 1 less, 2 greater).
 */
#include <Origin.h>
#include <event_utils.h>
#include <report_utils.h>
#include <ReportTree.h>

static int qz_trim(vector &v)
{
	int n = v.GetSize();
	while (n > 0 && is_missing_value(v[n - 1])) n--;
	return n;
}

static void qz_put(Worksheet &wks, string name, vector &v, int n)
{
	int c = wks.AddCol(name);
	Column col(wks, c);
	col.SetLongName(name);
	Dataset ds(wks, c);
	vector o(n);
	for (int i = 0; i < n; i++) o[i] = v[i];
	ds = o;
}

int qz_pss_prop(string book, int kind, double pnull, double palt, double alpha, int tail,
	string tag)
{
	WorksheetPage wp(book);
	if (!wp) return -1;
	Worksheet wks = wp.Layers(0);
	if (!wks) return -2;
	Dataset dsz(wks, 0), dpw(wks, 1);
	vector sizes = dsz, powers = dpw;
	int ns = qz_trim(sizes), np = qz_trim(powers);
	vector pw(ns), sz(np), act(np);
	pw = NANUM; sz = NANUM; act = NANUM;
	int rp = 0, rs = 0, ra = 0;
	for (int i = 0; i < ns; i++)
	{
		double p = NANUM;
		if (kind == 1)
			rp = pss_one_sample_proportion_test_power(palt, pnull, alpha, (unsigned int)sizes[i], tail, p);
		else
			rp = pss_two_sample_proportion_test_power(pnull, palt, alpha, (unsigned int)sizes[i], tail, p);
		pw[i] = p;
	}
	for (int j = 0; j < np; j++)
	{
		unsigned int n = 0;
		string m1, m2;
		if (kind == 1)
			rs = pss_proportion_test_samplesize("Null Proportion", "Alternative Proportion",
				palt, pnull, alpha, powers[j], tail, pss_type_one_proportion, n, m1, m2);
		else
			rs = pss_proportion_test_samplesize("1st Group Proportion", "2nd Group Proportion",
				pnull, palt, alpha, powers[j], tail, pss_type_two_proportion, n, m1, m2);
		sz[j] = n;
		double p = NANUM;
		if (kind == 1)
			ra = pss_one_sample_proportion_test_power(palt, pnull, alpha, n, tail, p);
		else
			ra = pss_two_sample_proportion_test_power(pnull, palt, alpha, n, tail, p);
		act[j] = p;
	}
	qz_put(wks, tag + " power at size", pw, ns);
	qz_put(wks, tag + " size for power", sz, np);
	qz_put(wks, tag + " actual power", act, np);
	LT_set_var(tag + "_r1", rp); LT_set_var(tag + "_r2", rs); LT_set_var(tag + "_r3", ra);
	return 0;
}
