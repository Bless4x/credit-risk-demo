// Scores applicants with the website's JavaScript scorecard (src/lib/scorecard.js).
// Used by check_parity.py. Usage: node scripts/score_node.mjs <scorecard.json> <applicants.json> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { prepare, scoreApplicant } from '../src/lib/scorecard.js';

const [modelPath, inPath, outPath] = process.argv.slice(2);
const model = JSON.parse(readFileSync(modelPath, 'utf8'));
const applicants = JSON.parse(readFileSync(inPath, 'utf8'));
const card = prepare(model);
const out = applicants.map((a) => {
  const r = scoreApplicant(card, a);
  return {
    score: r.score,
    probability_of_default: r.probabilityOfDefault,
    decision: r.decision,
    points: Object.fromEntries(r.rows.map((x) => [x.feature, x.points])),
    bins: Object.fromEntries(r.rows.map((x) => [x.feature, x.bin])),
    reasons: r.reasons,
  };
});
writeFileSync(outPath, JSON.stringify(out));
console.log(`scored ${out.length} applicants in JavaScript`);
