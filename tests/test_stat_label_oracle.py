"""The pure reader of ``tools/plot_corpus/stat_label_oracle.py`` (wave 45, ``stat-page-text``).

The COM run itself needs Origin and is not tested here; this pins how a dumped format tree becomes
the recorded keys, so a changed node path fails loudly instead of recording ``None`` everywhere.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))

from stat_label_oracle import KEYS, read_tree_keys  # noqa: E402

LAYER = "/Page/Layers/All"


def test_a_box_pages_label_nodes_are_read_by_path() -> None:
    tree = {
        f"{LAYER}/Axes/X/Labels/BottomLabels/Prefix": "Clip |--",
        f"{LAYER}/Axes/X/Labels/BottomLabels/ColumnLabelType": "3|3",
        f"{LAYER}/Axes/X/Labels/BottomLabels/LevelCount": "2|2",
        f"{LAYER}/Axes/X/Labels/All/Type": "6|6",
        f"{LAYER}/Groups/All/Subgrouping/SubgroupColLabel": "3|3",
    }
    got = read_tree_keys(tree)
    assert got["prefix"] == "Clip "
    assert got["column_label_type"] == "3"
    assert got["level_count"] == "2"
    assert got["labels_type"] == "6"
    assert got["subgroup_col_label"] == "3"
    assert got["gap"] is None  # an absent node is None, never a default


def test_every_key_path_is_under_the_layer_tree() -> None:
    assert all(p.startswith(LAYER) for p in KEYS.values())
