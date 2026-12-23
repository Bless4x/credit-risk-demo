"""Parity check: the website's JavaScript scorecard must agree with the project's Python code.

It scores real applicants (every loan in the cleaned data, so 32,409 rows, plus
hand-made edge cases that sit exactly on every bin boundary) twice:

    * in Python, with credit_risk.score.Scorecard from the original project
    * in JavaScript, with src/lib/scorecard.js run through Node

and compares them. Bins, points per feature, total score and decision must
match exactly. Reason codes are compared for the 6,482 test-set applicants and
the edge cases. The probability of default must agree to within 1e-12
(both sides use 64-bit floating point, so tiny last-digit differences in exp()
are the only allowed gap).

Read-only on the project folder. Run:

    python -I -B scripts/check_parity.py
    python -I -B scripts/check_parity.py --repo path/to/credit-risk-scorecard
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
DEMO = HERE.parent
DEFAULT_REPO = Path("C:/Users/USER/Projects/fintech/credit-risk-scorecard")
PD_TOLERANCE = 1e-12


def plain(v):
    if v is None:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    if hasattr(v, "item"):
        v = v.item()
        if isinstance(v, float) and math.isnan(v):
            return None
    return v


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", type=Path, default=DEFAULT_REPO)
    args = ap.parse_args()
    repo = args.repo.resolve()
    sys.path.insert(0, str(repo))

    import numpy as np
    import pandas as pd

    from credit_risk.data import clean, load_raw, split
    from credit_risk.score import Scorecard

    model_path = DEMO / "src" / "data" / "scorecard.json"
    card = Scorecard.load(model_path)
    feats = card.features

    df, _ = clean(load_raw(repo / "data" / "raw" / "credit_risk_dataset.csv"))
    _, _, test = split(df)

    # Edge cases: every numeric edge, a hair either side, missing values, every category
    base = dict(test.iloc[0][feats])
    edge_rows = []
    for f in feats:
        b = card.binnings[f]
        if b.kind == "numeric":
            for e in b.edges:
                for v in (e, np.nextafter(e, -np.inf), np.nextafter(e, np.inf), round(e, 2)):
                    edge_rows.append({**base, f: float(v)})
            edge_rows.append({**base, f: float("nan")})
            edge_rows.append({**base, f: 0.0})
        else:
            for c in list(b.groups) + ["UNKNOWN_CATEGORY"]:
                edge_rows.append({**base, f: c})
            edge_rows.append({**base, f: None})
    edges = pd.DataFrame(edge_rows)[feats]
    # pandas needs the categorical columns as object, numeric as float
    for f in feats:
        if card.binnings[f].kind == "numeric":
            edges[f] = pd.to_numeric(edges[f], errors="coerce")

    sets = {
        "all cleaned rows": (df[feats].reset_index(drop=True), False),
        "test set": (test[feats].reset_index(drop=True), True),
        "edge cases": (edges.reset_index(drop=True), True),
    }

    ok = True
    with tempfile.TemporaryDirectory() as tmp:
        for name, (data, with_reasons) in sets.items():
            py = card.score(data)
            py_bins = {f: card.binnings[f].labels(data[f]) for f in feats}
            py_reasons = card.reasons(data) if with_reasons else None

            records = [{f: plain(row[f]) for f in feats} for _, row in data.iterrows()]
            inp, out = Path(tmp) / "in.json", Path(tmp) / "out.json"
            inp.write_text(json.dumps(records), encoding="utf-8")
            subprocess.run(["node", str(HERE / "score_node.mjs"), str(model_path), str(inp), str(out)],
                           check=True, cwd=DEMO)
            js = json.loads(out.read_text(encoding="utf-8"))

            mism = {"bins": 0, "points": 0, "score": 0, "decision": 0, "reasons": 0}
            max_pd_gap = 0.0
            pd_exact = 0
            for i, j in enumerate(js):
                for f in feats:
                    if j["bins"][f] != py_bins[f].iloc[i]:
                        mism["bins"] += 1
                    if j["points"][f] != int(py.loc[i, f]):
                        mism["points"] += 1
                if j["score"] != int(py.loc[i, "score"]):
                    mism["score"] += 1
                if j["decision"] != py.loc[i, "decision"]:
                    mism["decision"] += 1
                gap = abs(j["probability_of_default"] - float(py.loc[i, "probability_of_default"]))
                max_pd_gap = max(max_pd_gap, gap)
                pd_exact += gap == 0
                if py_reasons is not None:
                    want = [{k: r[k] for k in ("feature", "applicant_bin", "points", "max_points", "points_lost")}
                            for r in py_reasons[i]]
                    if j["reasons"] != want:
                        mism["reasons"] += 1
            if not with_reasons:
                mism.pop("reasons")
            passed = all(v == 0 for v in mism.values()) and max_pd_gap <= PD_TOLERANCE
            ok &= passed
            print(f"{name}: {len(js)} applicants | mismatches {mism} | "
                  f"PD identical in {pd_exact}/{len(js)}, largest PD gap {max_pd_gap:.2e} | "
                  f"{'PASS' if passed else 'FAIL'}")

    print("PARITY PASSED" if ok else "PARITY FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
