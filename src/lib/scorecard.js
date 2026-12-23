// The credit scorecard, ported line by line from the Python project
// (credit_risk/woe.py, scorecard.py and score.py). It reads the exported
// models/scorecard.json and does exactly what the Python code does:
//   1. put each input into a bin (numeric: (a, b] ranges; categorical: groups)
//   2. look up the whole-number points for that bin and add them up
//   3. compute the probability of default from the unrounded WoE values
//   4. list the features where the applicant lost the most points (reason codes)
// No dependencies, so the same file runs in the browser and in Node
// (scripts/check_parity.py uses it through scripts/score_node.mjs).

export const MISSING = 'Missing';
export const UNSEEN = '(unseen value)';

// Python's f"{v:g}": 6 significant digits, trailing zeros removed.
export function formatG(v) {
  if (v === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(v)));
  if (exp < -4 || exp >= 6) {
    let [m, e] = v.toExponential(5).split('e');
    if (m.includes('.')) m = m.replace(/0+$/, '').replace(/\.$/, '');
    const n = Number(e);
    return `${m}e${n < 0 ? '-' : '+'}${String(Math.abs(n)).padStart(2, '0')}`;
  }
  let s = v.toFixed(Math.max(0, 5 - exp));
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}

// woe.numeric_labels
export function numericLabels(edges) {
  if (!edges.length) return ['All'];
  const names = [`<= ${formatG(edges[0])}`];
  for (let i = 1; i < edges.length; i += 1) names.push(`(${formatG(edges[i - 1])}, ${formatG(edges[i])}]`);
  names.push(`> ${formatG(edges[edges.length - 1])}`);
  return names;
}

function isMissing(x) {
  return x === null || x === undefined || x === '' || (typeof x === 'number' && Number.isNaN(x));
}

// Binning.labels for one value
export function binLabel(binning, value) {
  if (binning.kind === 'numeric') {
    const v = isMissing(value) ? NaN : Number(value);
    if (Number.isNaN(v)) return MISSING;
    // np.searchsorted(edges, v, side="left"): number of edges strictly below v
    let idx = 0;
    while (idx < binning.edges.length && binning.edges[idx] < v) idx += 1;
    return numericLabels(binning.edges)[idx];
  }
  const c = isMissing(value) ? MISSING : String(value);
  return Object.prototype.hasOwnProperty.call(binning.groups, c) ? binning.groups[c] : c;
}

// Pre-computes lookups once per model.
export function prepare(model) {
  const points = {};
  const best = {};
  for (const r of model.points_table) {
    (points[r.feature] ||= {})[r.bin] = r.points;
    if (r.bin !== UNSEEN) best[r.feature] = Math.max(best[r.feature] ?? -Infinity, r.points);
  }
  return { model, points, best };
}

// Score one applicant. `inputs` uses the data set's column names.
export function scoreApplicant(prepared, inputs, cutoff = prepared.model.cutoff, top = 3) {
  const { model, points, best } = prepared;
  const rows = [];
  let total = 0;
  let sum = 0;
  for (const f of model.features) {
    const b = model.binnings[f];
    const label = binLabel(b, inputs[f]);
    const lookup = points[f];
    const pts = Object.prototype.hasOwnProperty.call(lookup, label) ? lookup[label] : lookup[UNSEEN];
    const woe = Object.prototype.hasOwnProperty.call(b.woe, label) ? b.woe[label] : 0.0;
    sum += model.coefficients[f] * woe;
    total += pts;
    rows.push({ feature: f, bin: label, points: pts, maxPoints: best[f], woe });
  }
  const z = model.intercept + sum;
  const pd = 1.0 / (1.0 + Math.exp(-z));

  // scorecard.reason_codes: the features furthest below their best possible points
  const reasons = rows
    .map((r) => ({ feature: r.feature, applicant_bin: r.bin, points: r.points, max_points: r.maxPoints, points_lost: r.maxPoints - r.points }))
    .filter((r) => r.points_lost > 0)
    .sort((a, b) => b.points_lost - a.points_lost || (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0))
    .slice(0, top);

  return {
    score: total,
    probabilityOfDefault: pd,
    decision: total >= cutoff ? 'APPROVE' : 'DECLINE',
    rows,
    reasons,
  };
}

// Lowest and highest total a scorecard allows (unseen bins excluded).
export function scoreRange(prepared) {
  let lo = 0;
  let hi = 0;
  for (const f of prepared.model.features) {
    const vals = Object.entries(prepared.points[f]).filter(([k]) => k !== UNSEEN).map(([, v]) => v);
    lo += Math.min(...vals);
    hi += Math.max(...vals);
  }
  return { lo, hi };
}

// scorecard.pd_from_score: the probability of default a points total stands for
export function pdFromScore(model, score) {
  const { factor, offset } = model.scaling;
  return 1 / (1 + Math.exp((score - offset) / factor));
}
