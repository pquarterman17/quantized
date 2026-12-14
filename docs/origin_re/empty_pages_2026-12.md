# Pages that open empty: what each is in Origin (2026-12-10)

Read back in Origin 2026b (owned `Origin.Application`, one project at a time, copies, nothing saved) by
`tools/plot_corpus/empty_pages_oracle.py` for the pages `tools/plot_corpus/empty_pages_census.py` lists as
filtered (`no bound curves or source hint`, or a source hint matching no book) or unrecovered, over the public corpus
(80 pages in 45 projects; 103 filtered layers). Structure only: no values.

Classes (per page, the most serious of its filtered layers):

- **a**: truly empty in Origin: the layer has no plot (a frame, an axis-only or layout layer). Correct as is.
- **b**: plots whose data is not in the file (function plots `F<n>`: Origin computes them). Honest.
- **c1**: plots whose data IS in the file (Origin draws points) but whose column id names no worksheet column:
  loose datasets (`[??]` data reference, no sheet; F-037 keeps them out of the Library) and analysis result sheets
  (fit curve, Pareto bin table). Before F-910 the plot vanished silently and the page was filtered; now the layer
  stays with the named reason `column_id_unresolved`. The data is still not bound: that is the gap left.
- **c2**: plots on data the file holds that the importer does not bind, other mechanisms (virtual matrix, `.opj`
  source hint, 3D, unbound plots on imported books).

Counts (pages): a 54, c1 20, c2 6.
The task's earlier count was 82 filtered + 23 unrecovered; this corpus checkout gives 103 filtered layers (79 pages after merging layers) and 36 unrecovered graph entries (35 of them the same pages), so the union is the 80 pages below.

Counts (filtered layers): a 75, c1 22, c2 6.

| Project (public/) | Page | Filtered layers | Class | What it is in Origin |
|---|---|---|---|---|
| ARETE-zzwl_origin-meteohydro-skills/python-origin-plotting/assets/scientific_color_reference/origin_scientific_colors.opju | ColorPage2 | 4 | a | no plot on the layer in Origin |
| HomeG0_F72_TBProduct_Femtosecond_Spectrocopy/F72_Femtosecond_Spectroscopy_TB_Product.opju | SYSTEM | 1 | a | internal record, not a page in Origin's list (SYSTEM) |
| MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju | Graph47 | 1 | a | no plot on the layer in Origin |
| MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju | Graph7 | 1 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/hyperspectral.opju | Graph1 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/hyperspectral.opju | Graph2 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/hyperspectral.opju | Graph6 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/hyperspectral.opju | Graph7 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/hyperspectral.opju | Graph8 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/origin.opju | Graph1 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/origin.opju | Graph15 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/origin.opju | Graph16 | 2 | a | no plot on the layer in Origin |
| PacoSanto_Data_Availability_papers/Communications Earth & Environment_Volcanic deposits from Mount Etna as high-fidelity lunar simulants for ISRU applications/Data/Raw and Analyzed/origin.opju | Graph20 | 2 | a | no plot on the layer in Origin |
| Tsui-laba_origin-template-studio/templates/CHARGE AND DISCHARGE.opj | Graph1 | 2 | a | no plot on the layer in Origin |
| Tsui-laba_origin-template-studio/templates/CV-TEST.opj | Graph1 | 2,3 | a | no plot on the layer in Origin |
| Tsui-laba_origin-template-studio/templates/PARTICLE SIZE.opj | Graph1 | 2 | a | no plot on the layer in Origin |
| Tsui-laba_origin-template-studio/templates/XRD1.opj | Graph1 | 3 | a | no plot on the layer in Origin |
| bctapia_10_585_PALS/PALS_10_585_v2.opju | Graph5 | 1 | a | no plot on the layer in Origin |
| bctapia_10_585_PALS/PALS_10_585_v2.opju | Graph7 | 1 | a | no plot on the layer in Origin |
| cropsinsilico_GRN_Model/Figure4.opju | Graph1 | 2 | a | no plot on the layer in Origin |
| dmmarkwork-cloud_mk10-aircraft-design/analysis/plots/corrected-airfoil-characteristics.opju | Graph1 | 1,2,3,4,5,6,7,8,9 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig3_ExtFig5/PerceivedRiskandPrediction.opju | Graph18C | 2 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig3_ExtFig5/PerceivedRiskandPrediction.opju | Graph28A | 3 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig3_ExtFig5/PerceivedRiskandPrediction.opju | Graph28C | 25,26,27 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig3_ExtFig5/PerceivedRiskandPrediction.opju | Graph99B | 1,2 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig3_ExtFig5/PerceivedRiskandPrediction.opju | Graph99BA | 1,2 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig3_ExtFig5/PerceivedRiskandPrediction.opju | Graph99BAA | 1,2 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/PerceivedRiskandPrediction.opju | Graph18C | 2 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/PerceivedRiskandPrediction.opju | Graph28A | 3 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/PerceivedRiskandPrediction.opju | Graph28C | 25,26,27 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/PerceivedRiskandPrediction.opju | Graph99B | 1,2 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/PerceivedRiskandPrediction.opju | Graph99BA | 1,2 | a | no plot on the layer in Origin |
| he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/PerceivedRiskandPrediction.opju | Graph99BAA | 1,2 | a | no plot on the layer in Origin |
| ilyas3169_Reputation-based-Priotization-and-Resource-Allocation-RPRA-for-vehicular-fog-computing/Trust_based_ComparisonWithParameters_VFC_12August2023V5.opju | Graph4 | 2 | a | no plot on the layer in Origin |
| ilyas3169_Reputation-based-Priotization-and-Resource-Allocation-RPRA-for-vehicular-fog-computing/Trust_based_ComparisonWithParameters_VFC_12August2023V5.opju | Layout5 | 1 | a | no plot on the layer in Origin |
| mobilebandwidth_Artifacts/plots/Figure_10.opju | Graph1A | 1,2 | a | no plot on the layer in Origin |
| mobilebandwidth_Artifacts/plots/Figure_4.opju | Graph3 | 2 | a | no plot on the layer in Origin |
| mobilebandwidth_Artifacts/plots/Figure_5.opju | Graph3 | 2 | a | no plot on the layer in Origin |
| mobilebandwidth_Artifacts/plots/Figure_7.opju | Graph3 | 2 | a | no plot on the layer in Origin |
| mobilebandwidth_Artifacts/plots/Figure_8.opju | Graph3 | 2 | a | no plot on the layer in Origin |
| mobilebandwidth_Artifacts/plots/Figure_9.opju | Graph1A | 1,2 | a | no plot on the layer in Origin |
| niloofarcrno_Techno-Economic-Model/TEA_ExcelGraphs.opju | Graph15 | 1 | a | no plot on the layer in Origin |
| niloofarcrno_Techno-Economic-Model/TEA_ExcelGraphs.opju | Graph16 | 1 | a | no plot on the layer in Origin |
| otyliab_acedemic-projects/Analiza-Spektroskopowa/Analiza-Spektroskopowa-Bialek.opju | Graph5 | 1 | a | no plot on the layer in Origin |
| otyliab_acedemic-projects/Analiza-Spektroskopowa/Protein_FTIR_Spectroscopy_Analysis.opju | Graph5 | 1 | a | no plot on the layer in Origin |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/30流线.opju | Graph1 | 1 | a | no plot on the layer in Origin |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/50流线.opju | Graph3 | 1 | a | no plot on the layer in Origin |
| stunnerx_CTDHNN-data-code/code/fig3/plot/Fig3_c_模式连接矩阵.opju | Graph1 | 1 | a | no plot on the layer in Origin |
| stunnerx_CTDHNN-data-code/code/fig4/plot/割值频率图.opju | Graph5 | 1 | a | no plot on the layer in Origin |
| uuina_origin-figure-mcp-skill/origin-figure-skill/scripts/_e2e_output.opju | Graph1 | 1 | a | no plot on the layer in Origin |
| uuina_origin-figure-mcp-skill/origin-figure-skill/scripts/_e2e_v2.opju | Graph1 | 1 | a | no plot on the layer in Origin |
| uuina_origin-figure-mcp-skill/origin-figure-skill/scripts/_e2e_v3.opju | Graph1 | 1 | a | no plot on the layer in Origin |
| yuanhui0325_RPRA_Reputation-based-Priotization-and-Resource-Allocation/Trust_based_ComparisonWithParameters_VFC_12August2023V5.opju | Graph4 | 2 | a | no plot on the layer in Origin |
| yuanhui0325_RPRA_Reputation-based-Priotization-and-Resource-Allocation/Trust_based_ComparisonWithParameters_VFC_12August2023V5.opju | Layout5 | 1 | a | no plot on the layer in Origin |
| 2296844646-tech_gabp/迭代次数.opju | Graph2 | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| 2296844646-tech_gabp/迭代次数.opju | Graph3 | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju | FitLine63 | 1 | c1 | column id names no worksheet column: analysis result sheet (fit / Pareto) |
| Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/figure_data_origin/RSOS_SC_all.opju | RSOS_SC_K | 1 | c1 | loose dataset (no sheet), NOT named yet: the project has no column-id table, so the legacy curve path runs |
| Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/figure_data_origin/RSOS_SC_all.opju | RSOS_SC_S | 1 | c1 | loose dataset (no sheet), NOT named yet: the project has no column-id table, so the legacy curve path runs |
| Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/figure_data_origin/RSOS_SC_all.opju | RSOS_SC_dis | 1 | c1 | loose dataset (no sheet), NOT named yet: the project has no column-id table, so the legacy curve path runs |
| Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/figure_data_origin/RSOS_TC_all.opju | RSOS_TC_K | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/figure_data_origin/RSOS_TC_all.opju | RSOS_TC_S | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/figure_data_origin/RSOS_TC_all.opju | RSOS_TC_dis | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju | Graph82 | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju | fig_dSOP_dSOC | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| ericmuckley_intelligent-characterization/data/2020_cupcts.opju | Graph5 | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/30流场.opju | Graph6 | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/50流场.opju | Graph10 | 1 | c1 | column id names no worksheet column: loose dataset (no sheet) |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju | FitLine1 | 1 | c1 | column id names no worksheet column: analysis result sheet (fit / Pareto) |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju | FitLine3 | 1 | c1 | column id names no worksheet column: analysis result sheet (fit / Pareto) |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju | FitLine4 | 1 | c1 | column id names no worksheet column: analysis result sheet (fit / Pareto) |
| shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju | FitLine5 | 1 | c1 | column id names no worksheet column: analysis result sheet (fit / Pareto) |
| zihaonian_MCM/paper_chart/Degree of impact of single stock commission changes on final returns.opju | Graph1B | 1,2 | c1 | column id names no worksheet column: analysis result sheet (fit / Pareto) |
| zihaonian_MCM/paper_chart/Degree of impact of single stock commission changes on final returns.opju | Graph2A | 1,2 | c1 | column id names no worksheet column: analysis result sheet (fit / Pareto) |
| ericmuckley_intelligent-characterization/data/cleaned_data.opju | exp_param_space | 1 | c2 | 3D plot (type 240) |
| gh_gerlachs_liborigin/tests/examples/data+graph-7.0.opj | Graph1 | 1 | c2 | .opj layer: source hint "Pd1" did not match an impor (plots on imported books) |
| gh_jgonera_openopj/support/test.opj | DeltaH | 1 | c2 | .opj layer: source hint "Pd1" did not match an impor (plots on imported books) |
| gh_jgonera_openopj/support/test.opj | ITCFINAL | 1,2 | c2 | .opj layer: source hint "Pd1" did not match an impor (plots on imported books); .opj layer: source hint "Pd2" did not match an impor (plots on imported books) |
| gh_jgonera_openopj/support/test.opj | mRawITC | 1 | c2 | .opj layer: source hint "Pd2" did not match an impor (plots on imported books) |
| meiwu5_MatToolBench/src/mattoolbench-container/vm/setup/qvasp-v2.25/Examples/Tools/3dband/3dband-origin.opj | Graph2 | - | c2 | unrecovered page; Origin has plots |

## After F-910

19 of the 22 c1 layers (17 pages) keep their layer with the reason `column_id_unresolved` instead of being filtered
(Origin lists plots for all 19: checked layer by layer against this read-back, 0 without plots). The 3 left are the
RSOS_SC pages, whose project has no column-id table at all (every dataset is loose), so the legacy curve path runs
and names nothing. Binding the data is the real gap and needs its own proof: a loose dataset is not a book (F-037),
and a fit-curve / Pareto sheet needs the sheet's columns read as a book first.

## Census on main at 2026-12-13 (`tools/plot_corpus/open_nothing_census.py`, page level)

72 pages have a layer that draws nothing (80 layers); of those, **39 pages draw nothing in any layer** (before
F-1030). By named reason (a page counts under each reason it carries):

| Pages | Reason | State |
|---|---|---|
| 9 | `data_not_saved` (4 also `error_bar_plot`) | honest: Origin computes or does not store the data |
| 7 | `column_not_resolved` (.opj) | 3 pages fixed by F-1030 (loose datasets, Tsui templates); 4 are 3dband (plot type 242 over one-cell datasets) |
| 4 | `histogram_of_several_columns` | side by side vs overlaid undecoded (F-889; a byte-27 patch test moved nothing, so it is not the layout) |
| 6 | `plot_type_not_drawn` | 3 before-after pages (F-802, 206 with X column plotted), 1 population pyramid (two turned layers), 1 floating stack, 1 sideways pair |
| 4 | `stat_plot_x_not_decoded` / `stat_labels_not_decoded` | open |
| 2 each | `x_not_imported`, `column_id_unresolved` | Pareto text X; tilapia map plots |
| 1 each | `x_not_a_column`, `book_not_imported`, `box_rule_not_the_apps`, `x_not_resolved` | open |

The plan's older reasons `x_token_differs`, `box_kind_not_decoded`, `text_x_bars_not_drawn`, `plot_row_range`
no longer leave a whole page empty. After F-1030: 36 pages draw nothing.

## The 36 pages by mechanism (2026-12-13, F-1080 / F-1081)

`open_nothing_census.py` on main plus a page roll-up (a page counts when every layer of it draws nothing):
36 pages in 14 projects. Read back from Origin 2026b where the file could not say (`empty_pages_oracle.py`,
`page_export_oracle.py`: own `Origin.Application`, copies, nothing saved) and from the saved previews.

| Pages | Mechanism | Drawn? |
|---|---|---|
| 9 | data not in the file (`data_not_saved`, Data Connector) | no: honest |
| 4 | 3D colour-map surface, plot type 242 (`3dband-origin` Graph1, 4, 5, 6; Graph2 is the unrecovered one): Origin's export is a perspective surface over a `[??]` loose dataset of 576 / 3,136 points | no: no 3D renderer; named `plot_3d_not_drawn` (F-1080) |
| 4 | histogram of several columns, SOP_meas | no: F-889 / F-1064 |
| 3 | before-after of three columns (`Degree of impact` Graph1, 2, 306) | no: the paired stage is exactly two columns |
| 4 | stat plot, X or label text not decoded | no |
| 6 | layouts with no stage: stacked tornado (TEA Graph9), floating columns (Graph26), turned pair (Graph278), RSOS_TC_BAR (a colour per point), TEA bar-of-pie x2 | no |
| 6 | other: Buce `.opj` box (type 206, 2 columns), Graph4A, Graph81, virtual-matrix pages x2, Absorption-D3 (empty in Origin too) | no |

No class could be proven AND drawn with the plot types and styles the app already renders, so no page opened
in this lane; the one change is the truthful reason for `3dband`.
