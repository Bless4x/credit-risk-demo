# Credit Risk Scorecard: live demo

An interactive web page for my [credit-risk-scorecard](https://github.com/Bless4x/credit-risk-scorecard) project.
Type in a loan applicant and the scorecard instantly gives a score, a probability of default, an approve or
decline decision at the project's cut-off of 537 points, and the top three reasons the score is lower.

It is a **learning project** built on the public
[Kaggle credit risk data set](https://www.kaggle.com/datasets/laotse/credit-risk-dataset). It is not a real
lending system and not financial advice.

## What you can do

1. **Score an applicant.** Change income, loan amount, home ownership, loan purpose, previous default and years
   in the current job. The score, probability of default, decision, reason codes and a per-question points table
   update as you type. Three presets load the real test-set applicants the project's own report uses as examples.
2. **Move the cut-off.** A slider shows, for the 6,482 test-set loans, what share would be approved, how many of
   those would default, how many defaulters and good borrowers are turned away, and an illustrative profit.
3. **Read the report card.** Test-set AUC, Gini, KS and PR-AUC, each with a one-line meaning.
4. **Learn how it works.** A plain-English walk-through and glossary.

Everything runs in the browser. There is no server.

## Where the numbers come from

| On the page | Source |
|---|---|
| Score, points, bins, decision, reason codes, probability of default | `src/data/scorecard.json`, an unchanged copy of the project's `models/scorecard.json`, applied by `src/lib/scorecard.js`, a line-by-line port of the project's Python scoring code |
| Cut-off explorer and score histogram | `src/data/test_scores.json`: how many test-set loans got each score and how many defaulted, rebuilt with the project's own cleaning, split (seed 42) and scorecard. The page counts the rates live |
| AUC, Gini, KS, PR-AUC, default rate, example applicants | `src/data/metrics.json`, copied from the project's `reports/metrics.json` |
| Form limits and allowed values | `src/data/ranges.json`, from the cleaned data |

At the 537 cut-off the page reproduces the project's report exactly: 3,602 of 6,482 approved, 8.47% bad rate.

## Checking the JavaScript against the Python

`scripts/check_parity.py` scores applicants with the project's Python code and with this site's JavaScript (run in
Node) and compares them:

* all 32,409 cleaned loans: bins, points per question, total score and decision
* the 6,482 test-set loans and 138 edge cases (values exactly on, just below and just above every bin boundary,
  missing values, unknown categories): the same plus the reason codes

Result of the last run: **0 mismatches** in every set. The probability of default agrees to within 2.2e-16
(last-digit floating-point differences in `exp`).

## How to run

```bash
npm install
npm run dev        # local development
npm run build      # production build in dist/
npm run preview    # serve the build
```

To regenerate the data files or rerun the parity check you need Python 3.10+, the project's requirements and its
raw CSV in `data/raw/` of the project folder. Both scripts only read from the project.

```bash
python -I -B scripts/export_data.py   --repo path/to/credit-risk-scorecard
python -I -B scripts/check_parity.py  --repo path/to/credit-risk-scorecard
```

## Limits

* The data's origin, currency and definition of default are not documented, and it may be partly simulated.
* It contains only loans that were granted, so it says nothing certain about people who were turned down.
* The +1 / -5 profit rule behind the cut-off is an assumption for illustration.

## Stack

Vite 5, React 18, Recharts. Plain JavaScript, no UI framework.

Built by Blessed Masai.
