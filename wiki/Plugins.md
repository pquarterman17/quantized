# Plugins

A plugin adds **file parsers**, **curve-fit models** and **pipeline steps** to Quantized without forking it. A plugin is an ordinary Python module: a single drop-in `.py` file, or an installed package.

> **Trust model.** A plugin is arbitrary Python that you chose to install, like anything you `pip install`. Quantized does not sandbox or vet it. Install only plugins you trust. A broken plugin is logged and skipped; it never crashes the app.

## What a plugin can add

| Contribution | Module-level list | What you provide | Shows up in |
|---|---|---|---|
| File parser | `PARSERS` | `extensions`, `read(path)`, optional `sniff(head_bytes)` | Normal import ([[Importing Data|Importing-Data]]) |
| Fit model | `FIT_MODELS` | unique `name`, `params`, `fn(x, p)`, optional `guess` | Fit model lists and `/api/fitting/models` ([[Curve Fitting|Curve-Fitting]]) |
| Pipeline step | `STEPS` | unique `name`, `fn(DataStruct, params)` | Registered and listable server-side; the interactive pipeline palette and template replay do not use plugin steps yet |

Rules worth knowing:

- A parser may claim a **new** extension but can never shadow a built-in one (such as `.xrdml`); that parser is rejected and the built-in keeps winning.
- Add a `sniff` function when your extension is shared by several formats (like `.dat`). It gets the first 64 KB of the file and always runs after the built-in sniffers.
- A fit model whose name already exists (built-in or another plugin) is rejected.
- A bad contribution is reported in `qz plugin list` while the plugin's other contributions still load.

## Where plugins go

| Way | How |
|---|---|
| Drop-in file | Put a `.py` file in the plugins folder (files starting with `_` are ignored) |
| Package | Install a package that exposes the `quantized.plugins` entry point |

| OS | Plugins folder |
|---|---|
| Windows | `%LOCALAPPDATA%\quantized\plugins\` |
| macOS | `~/Library/Application Support/quantized/plugins/` |
| Linux | `~/.config/quantized/plugins/` |

`QZ_CONFIG_DIR` relocates the whole config folder. For a package, in its `pyproject.toml`:

```toml
[project.entry-points."quantized.plugins"]
my_plugin = "my_plugin.plugin"     # a module defining QZ_PLUGIN and its lists
```

## A minimal plugin

Save as `demo_plugin.py` in the plugins folder:

```python
import numpy as np
from quantized.datastruct import DataStruct

QZ_PLUGIN = {"name": "Demo Plugin", "version": "0.1.0", "api_version": 1}   # required

def gaussian(x, p):
    a, mu, sigma = p
    return a * np.exp(-((x - mu) ** 2) / (2.0 * sigma**2))

FIT_MODELS = [
    {"name": "Demo Gaussian", "params": ["A", "mu", "sigma"],
     "fn": gaussian, "guess": [1.0, 0.0, 1.0]},
]
```

Every plugin needs the `QZ_PLUGIN` manifest with `"api_version": 1`; without it (or with a version this build does not speak) the plugin is skipped with a warning. The [full guide](https://github.com/pquarterman17/quantized/blob/main/docs/plugins.md) has a worked example with a parser (reading a made-up `.demo` format into a `DataStruct`) and a step as well.

## How it is loaded

Plugins are discovered **once at startup**, so restart the app after adding one. Check what was found:

```console
$ qz plugin list
demo_plugin  (Demo Plugin v0.1.0)  [loaded]
    fit models: Demo Gaussian
broken_one  [error]
    ! import failed: No module named 'numpyy'
```

The first column is the plugin's **source identifier** (file name without `.py`, or the entry-point name).

## Turning a plugin off

```bash
qz plugin disable broken_one      # recorded in <config dir>/plugins.json
qz plugin enable broken_one
```

A disabled plugin is never imported, so this is safe for one that errors on import. An unknown name is rejected with the list of known ones.

## Publishing

There is no plugin registry. Share a normal installable Python package with the entry point above, and pin a `quantized` version range in its dependencies. The guide's [Publishing section](https://github.com/pquarterman17/quantized/blob/main/docs/plugins.md#publishing--discovering-plugins) has the details.

See also [[Scripting & API|Scripting-and-API]] for the other ways to extend and automate the app.
