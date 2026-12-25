# Scripting & API

Everything the app does to your data is also reachable from code. There are four doors, from lightest to heaviest:

| Door | Use it for | Needs a server? |
|---|---|---|
| `import quantized.api as qz` | Notebooks, scripts, CI: load, smooth, fit, report, convert | No |
| `qz` command line | Batch convert, re-run a recipe, manage plugins | No |
| `quantized.client` | Drive an already-running app from Python | Yes |
| HTTP API (`/api/...`) | Any other language or tool | Yes |

Install the package first ([[Installation]]). The importable package and commands are plain `quantized` / `qz`; only the PyPI name is `quantized-lab`.

## Python API: `quantized.api`

The blessed, stable surface. Names are frozen by a test, so a rename breaks the build on purpose. Importing it pulls in matplotlib (for rendering), so it is heavier than `import quantized`.

```python
import quantized.api as qz

data = qz.load("scan.xy")                      # any registered format -> DataStruct
x, y = data.time, data.column(0)

peaks = qz.integrate_peaks(x, y, [(28.0, 32.0)])           # net area / centroid / FWHM
fit = qz.fit_single_peak(x, y, 28.0, 32.0, seed_center=30.0, model="Gaussian")
fit2 = qz.fit_model("Gaussian", x, y)                      # any built-in model by name

report = qz.from_stats_table([{"region": "111", **peaks["peaks"][0]}], title="Peak integration")
open("report.html", "w").write(qz.to_html(report.to_dict()))
pdf = qz.render_figure(x, [("intensity", y)], fmt="pdf")   # publication vector
```

Every parser returns a frozen `DataStruct` with `.time`, `.values`, `.labels`, `.units`, `.metadata`.

### What is in it

| Area | Functions |
|---|---|
| Load / save | `load`, `save_table`, `read_workspace`, `read_origin_books`, `convert_origin_project` |
| Data operations | `smooth`, `derivative`, `log_derivative`, `cumulative_integral`, `normalize`, `resample`, `median_filter`, `despike`, `lowess`, `hilbert_envelope`, `run_signal_op` |
| Reduce XY | `bin_average`, `average_duplicates`, `keep_every_nth` |
| Columns and datasets | `evaluate_formula`, `add_formula_columns`, `dataset_algebra`, `average_curves`, `seed_error_roles` |
| Fitting | `fit_model`, `curve_fit`, `fit_single_peak`, `fit_multi_peak`, `surface_fit`, `fit_ellipse`, `tauc_fit` |
| Peaks and baselines | `find_peaks_robust`, `integrate_peaks`, `batch_integrate_peaks`, `estimate_background`, `fit_region_background`, `baseline_als`, `baseline_modpoly`, `baseline_rolling_ball`, `anchor_baseline`, `shirley_background`, `xrd_low_angle_background`, `footprint_correction`, `apply_corrections` |
| Statistics | `descriptive_stats`, `lin_regress`, `t_test`, `anova1`, `anova2`, `tukey_hsd`, `mann_whitney`, `kruskal_wallis`, `shapiro_wilk`, `pca_analysis`, `multiple_regression`, `correlation_matrix`, `recommend_test`, `fit_distribution`, `required_n`, and more |
| Plot statistics | `box_stats`, `grouped_box_stats`, `violin_kde`, `qq_plot`, `histogram` |
| Reports | `ReportSheet`, `section`, `text_block`, `table_block`, `params_block`, `figure_block`, `from_curve_fit`, `from_multipeak_fit`, `from_anova`, `from_stats_table`, `from_integrate`, `from_batch_integrate`, `render_report`, `to_html`, `to_latex` |
| Figures | `render_figure`, `render_map_figure`, `render_statplot_figure` |

Operations take a `DataStruct` first and options by keyword; `channels=[0]` picks columns.

### Saved projects and Origin files, no app needed

```python
ws = qz.read_workspace("run42.dwk")            # refuses a newer-version file, never half-reads
sweep = ws.dataset("sweep.dat").data           # the worksheet as the app shows it
smooth = qz.smooth(sweep, method="savitzky-golay", window=5)
dmdh = qz.derivative(sweep, channels=[0])

books = qz.read_origin_books("legacy.opj")     # one DataStruct per book/sheet
report = qz.convert_origin_project("legacy.opj", "out", "xlsx")
qz.save_table(books[0], "first_book.csv")      # Long Name + Units header rows
```

`save_table` and `convert_origin_project` never overwrite unless you pass `overwrite=True`, and never write over an input file. See [[Origin Interop|Origin-Interop]].

### Talking to a running app: `quantized.client`

Needs the `client` extra (`pip install "quantized-lab[client]"`). The server keeps no worksheet state, so this client cannot see the project open in a browser tab; it works on files and numbers.

```python
from quantized.client import QuantizedClient

client = QuantizedClient()                     # QZ_URL, else http://127.0.0.1:8000
ds = client.import_bytes("scan.csv")
fit = client.fit("Gaussian", list(ds.time), list(ds.column(0)))
```

Other methods: `health`, `import_path`, `read_workspace`, `apply_corrections`, `fit_dream`, `job_status`, `cancel_job`. The first request checks that the server really is Quantized.

## Command line

| Command | What it does |
|---|---|
| `qz` | Serve on `http://127.0.0.1:8000` and open a browser tab |
| `qz --port 9000` | Different port (busy default port falls back to a free one; an explicit busy `--port` is an error) |
| `qz --no-browser` | Headless server; never auto-exits |
| `qz --desktop` | Native window (needs `[desktop]` extra) |
| `qz --dev` | Contributor mode: Vite HMR plus reloading backend |
| `qz --calc` | Calculator-only view; same as `diraculator` (see [[DiraCulator]]) |
| `qz --host H --allow-remote` | Bind a non-loopback host (exposes the app to the network) |
| `qz --version` | Print the version |
| `qz convert FILES... --to FMT --out DIR` | Batch-convert data files and Origin projects |
| `qz run RECIPE.json FILES... --out DIR` | Re-run a saved analysis template headless |
| `qz plugin list \| enable NAME \| disable NAME` | Manage plugins ([[Plugins]]) |
| `qz upload-cache [info \| clear]` | Inspect or clear staged Origin uploads (`--yes` skips the prompt) |

### `qz convert`

```bash
qz convert *.opj archive/**/*.opju --to xlsx --out converted/
qz convert scan.nxs fit.mat wave.ibw --to csv --out out/
qz convert scan.xrdml run.dat                  # --to auto: next to each input
qz convert *.raw --to nxs --guess              # print the guesses, write nothing
qz convert --gui scan.xrdml                    # the small quick-convert window
```

- `--to` is one of `csv xlsx xy h5 nxs mat json npz sqlite xml nc` (and `dwk` for Origin projects), or `auto` (default).
- Origin projects convert every book and sheet without Origin, failing closed per book. A summary line per input is printed and `<out>/convert-report.json` lists every book, output and problem.
- Other options: `--allow-partial`, `--no-metadata`, `--report PATH`, `--overwrite`, `--install-context-menu` / `--uninstall-context-menu`.
- Nothing is overwritten without `--overwrite`. Exit status: 0 all converted, 1 any file failed or was partial, 2 usage error.

### `qz run`

```bash
qz run "Peak fit.json" scans/*.csv --out results/
qz run recipe.json a.dat b.dat --out out/ --format xlsx --figures pdf
qz run subtract.json sample.csv --background empty_cell.csv --out out/
```

Recipes come from the Pipeline panel (Templates, Export) or the Recipe Library. A recipe with a step that cannot be replayed exactly is refused before any file is read, with each step named. Full rules: [headless-recipes.md](https://github.com/pquarterman17/quantized/blob/main/docs/headless-recipes.md). A recorded pipeline also exports as a Python script built on `quantized.api` (Pipeline panel, Export script).

### Environment variables

| Variable | Effect |
|---|---|
| `QZ_AUTO_SHUTDOWN=0` | Keep the server running after the last tab closes |
| `QZ_AUTO_SHUTDOWN_IDLE_HOURS` | How long the server waits for a tab that went away without closing (asleep, discarded, crashed); default 24 |
| `QZ_API_TOKEN` | Use your own API token (at least 32 characters from `A-Z a-z 0-9 . _ ~ -`) |
| `QZ_URL` | Server URL for `quantized.client` |
| `QZ_CONFIG_DIR` | Override the per-user config folder (prefs, plugins, import filters) |
| `QZ_DATA_ROOTS` | Extra folders the server may read by path, beyond your home, temp and the working folder unless it is a drive or filesystem root (path-separator list) |
| `QZ_ORIGIN_COM=1` | Enable the Windows-only Send to Origin (COM) bridge |
| `QZ_WIN_CLIPBOARD=1` | Windows desktop window only: native vector Copy figure |

## HTTP API

The app is a FastAPI server; the browser UI uses the same `/api/*` routes you can call. The schema is committed in the repo as [frontend/api/openapi.json](https://github.com/pquarterman17/quantized/blob/main/frontend/api/openapi.json).

| Route | Purpose |
|---|---|
| `GET /api/health` | Liveness (the only route that needs no token) |
| `GET /api/fitting/models` | List fit models |
| `GET /api/calc/catalog` | List the calculator operations (`?domain=` filters); see [[DiraCulator]] |
| `GET /api/calc/describe/{name}` | One operation's parameters |
| `POST /api/calc/call` | Run one: body `{"name": "xray.bragg_d_spacing", "params": {...}}` |

Long work (for example a DREAM posterior run via `POST /api/fitting/bumps` with `engine: "dream"`) returns a job you poll:

| Route | Purpose |
|---|---|
| `GET /api/jobs` | All jobs |
| `GET /api/jobs/{id}` | Status, progress, message |
| `GET /api/jobs/{id}/result` | Result (409 until done) |
| `POST /api/jobs/{id}/cancel` | Cooperative cancel |

There is no generic "submit a job" route; jobs are started by the routes that need them.

### Authentication

Every `/api` route except `/api/health` needs a per-launch token, sent as the `X-Quantized-Token` header (the browser gets it as a cookie from the launch URL). For scripts, pick the token yourself:

```bash
export QZ_API_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
qz --no-browser &
curl -H "X-Quantized-Token: $QZ_API_TOKEN" http://127.0.0.1:8000/api/fitting/models
curl -H "X-Quantized-Token: $QZ_API_TOKEN" -H "Content-Type: application/json" \
     -d '{"name":"constants.list","params":{}}' http://127.0.0.1:8000/api/calc/call
```

A missing or wrong token gets `401`. Uploads are capped at 512 MiB per multipart request and 256 MiB for other bodies (`413` beyond that). Details, including the content-security policy: [api_auth.md](https://github.com/pquarterman17/quantized/blob/main/docs/api_auth.md).

## More

- [[Projects & Reproducibility|Workspaces-and-Reproducibility]] for pipelines, templates and `.dwk` files
- [[Plugins]] to add parsers, fit models and steps
- [Headless recipes](https://github.com/pquarterman17/quantized/blob/main/docs/headless-recipes.md), [pipeline replay](https://github.com/pquarterman17/quantized/blob/main/docs/pipeline-studio-replay.md)
