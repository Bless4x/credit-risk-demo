"""Export everything the demo website needs from the credit-risk-scorecard project.

Read-only: it imports the project's own Python package and reads its files, but
never writes inside the project folder. Everything lands in ../src/data/.

Run from anywhere (Python 3.10+, with the project's requirements installed):

    python -I -B scripts/export_data.py
    python -I -B scripts/export_data.py --repo path/to/credit-risk-scorecard

-I keeps the run isolated from the current folder and environment variables;
-B stops Python writing __pycache__ folders into the project.

Outputs
    src/data/scorecard.json      models/scorecard.json, copied unchanged
    src/data/metrics.json        headline test metrics and the saved example applicants
    src/data/test_scores.json    how many test-set loans got each score, and how many of them defaulted
    src/data/ranges.json         allowed values and ranges of each input, from the cleaned data
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "src" / "data"
DEFAULT_REPO = Path("C:/Users/USER/Projects/fintech/credit-risk-scorecard")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", type=Path, default=DEFAULT_REPO)
    args = ap.parse_args()
    repo = args.repo.resolve()
    sys.path.insert(0, str(repo))

    from credit_risk import config
    from credit_risk.data import clean, load_raw, split
    from credit_risk.metrics import cutoff_table
    from credit_risk.score import Scorecard

    OUT.mkdir(parents=True, exist_ok=True)

    # 1. The model itself, unchanged
    shutil.copyfile(repo / "models" / "scorecard.json", OUT / "scorecard.json")
    card = Scorecard.load(repo / "models" / "scorecard.json")

    # 2. Headline metrics, copied (not recomputed) from reports/metrics.json
    m = json.loads((repo / "reports" / "metrics.json").read_text(encoding="utf-8"))
    test = m["performance"]["main_scorecard"]["test"]
    metrics = {
        "source": "reports/metrics.json",
        "test": {k: test[k] for k in ("auc", "gini", "ks", "pr_auc", "brier", "rows", "default_rate", "at_score")},
        "train_auc": m["performance"]["main_scorecard"]["train"]["auc"],
        "baseline_test_auc": m["performance"]["onehot_baseline"]["test"]["auc"],
        "psi_train_vs_test": m["stability"]["psi_train_vs_test"],
        "cutoff": m["cutoff"]["chosen"],
        "cutoff_rule": m["cutoff"]["rule"],
        "cutoff_chosen_on": m["cutoff"]["chosen_on"],
        "cutoff_test": m["cutoff"]["test"],
        "data": {"raw_rows": m["data"]["raw_rows"], "clean_rows": m["data"]["clean_rows"], "splits": m["data"]["splits"]},
        "examples": m["examples"],
    }
    (OUT / "metrics.json").write_text(json.dumps(metrics, indent=1), encoding="utf-8")

    # 3. Test-set score distribution, rebuilt with the project's own cleaning, split and scorecard
    df, _ = clean(load_raw(repo / "data" / "raw" / "credit_risk_dataset.csv"))
    _, _, test_df = split(df)
    scored = card.score(test_df)
    y = test_df[config.TARGET].astype(int)
    dist = (
        scored.assign(bad=y.values)
        .groupby("score")["bad"].agg(["size", "sum"]).reset_index().sort_values("score")
    )
    by_score = [[int(r.score), int(r.size), int(r.sum)] for r in dist.itertuples()]

    # Check: the distribution must reproduce the project's own cut-off table exactly
    ref = cutoff_table(y, scored["score"], [m["cutoff"]["chosen"]])
    row = ref.iloc[0]
    saved = m["cutoff"]["test"]
    assert len(test_df) == test["rows"], (len(test_df), test["rows"])
    assert int(row["approved"]) == int(saved["approved"]), (row["approved"], saved["approved"])
    assert abs(row["bad_rate_approved"] - saved["bad_rate_approved"]) < 1e-12
    n_appr = sum(n for s, n, _ in by_score if s >= saved["cutoff"])
    assert n_appr == int(saved["approved"])

    (OUT / "test_scores.json").write_text(json.dumps({
        "source": "test split (20%, seed 42) rebuilt with credit_risk.data.clean/split, scored with models/scorecard.json",
        "rows": int(len(test_df)),
        "bads": int(y.sum()),
        "by_score": by_score,
    }), encoding="utf-8")

    # 4. Input ranges from the cleaned data (all rows, used only to set form limits)
    ranges = {
        "person_income": {"min": float(df.person_income.min()), "max": float(df.person_income.max()),
                          "p01": float(df.person_income.quantile(0.01)), "p99": float(df.person_income.quantile(0.99))},
        "loan_amnt": {"min": float(df.loan_amnt.min()), "max": float(df.loan_amnt.max())},
        "person_emp_length": {"min": float(df.person_emp_length.min()), "max": float(df.person_emp_length.max()),
                              "missing_share": float(df.person_emp_length.isna().mean())},
        "loan_percent_income": {"min": float(df.loan_percent_income.min()), "max": float(df.loan_percent_income.max())},
        "person_home_ownership": sorted(df.person_home_ownership.dropna().unique().tolist()),
        "loan_intent": sorted(df.loan_intent.dropna().unique().tolist()),
        "cb_person_default_on_file": sorted(df.cb_person_default_on_file.dropna().unique().tolist()),
        "descriptions": {f: config.DESCRIPTIONS[f] for f in card.features},
    }
    (OUT / "ranges.json").write_text(json.dumps(ranges, indent=1), encoding="utf-8")

    print(f"Exported to {OUT}")
    print(f"  test rows {len(test_df)}, defaults {int(y.sum())}, distinct scores {len(by_score)}")
    print(f"  cut-off {saved['cutoff']:g}: approved {n_appr} (matches reports/metrics.json)")


if __name__ == "__main__":
    main()
