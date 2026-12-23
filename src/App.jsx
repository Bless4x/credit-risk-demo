import { useCallback, useMemo, useState } from 'react';
import model from './data/scorecard.json';
import metrics from './data/metrics.json';
import { prepare, scoreRange } from './lib/scorecard.js';
import ScoreSection from './ScoreSection.jsx';
import CutoffSection from './CutoffSection.jsx';

const REPO = 'https://github.com/Bless4x/credit-risk-scorecard';
const PORTFOLIO = 'https://blessedmasai.inkristdesigns.tech';

const t = metrics.test;
const f4 = (v) => v.toFixed(4);

const METRICS = [
  {
    name: 'AUC',
    value: f4(t.auc),
    meaning: `Pick one borrower who defaulted and one who repaid at random: ${Math.round(t.auc * 100)} times in 100 the defaulter gets the lower score. 0.5 is a coin toss, 1 is perfect.`,
  },
  {
    name: 'Gini',
    value: f4(t.gini),
    meaning: 'The same idea as AUC on a 0 to 1 scale (Gini = 2 × AUC − 1). Banks often quote this one. 0 means no skill.',
  },
  {
    name: 'KS',
    value: f4(t.ks),
    meaning: `The biggest gap between the share of defaulters and the share of good borrowers below any one score (here at ${t.at_score} points). Higher means the two groups are better pulled apart.`,
  },
  {
    name: 'PR-AUC',
    value: f4(t.pr_auc),
    meaning: `How well the model finds defaulters without too many false alarms. A model with no skill would get about ${f4(t.default_rate)}, the share of loans that defaulted.`,
  },
];

const STEPS = [
  {
    title: 'Start from past loans',
    body: `The model learned from ${metrics.data.clean_rows.toLocaleString('en-US')} past personal loans in a public Kaggle data set, after removing duplicates and impossible rows. For each loan we know the answers on the application and whether the borrower repaid or defaulted. To default means to stop repaying.`,
  },
  {
    title: 'Hold some loans back for an honest test',
    body: 'The loans were split: 60% to build the model, 20% to make choices like the cut-off, and 20% kept aside as a test. The test loans are only used at the very end, like a final exam the model has never seen.',
  },
  {
    title: 'Put every answer into groups',
    body: 'Each answer is sorted into a group, called a bin. Income, for example, becomes bands like "over 55,000, up to 63,000". Grouping keeps odd values from distorting things and makes the result easy to read.',
  },
  {
    title: 'Measure how risky each group is',
    body: 'For each group we compare its share of defaulters with its share of good borrowers. This number is called the Weight of Evidence (WoE). Above zero: riskier than average. Below zero: safer than average.',
  },
  {
    title: 'Let a logistic regression weigh the questions',
    body: 'A logistic regression is a classic statistics method that turns several pieces of evidence into one probability between 0 and 1. It decides how much each question should count. Here the strongest signal was how big the loan is compared with income.',
  },
  {
    title: 'Turn it into points',
    body: `The model is rescaled into simple points so anyone can follow it: ${model.scaling.base_score} points means odds of ${model.scaling.base_odds} good borrowers to 1 bad one, and every extra ${model.scaling.pdo} points doubles those odds. Each group gets a whole number of points and the score is just the sum.`,
  },
  {
    title: 'Decide and explain',
    body: `Approve at or above the cut-off of ${metrics.cutoff} points. For anyone, the reason codes list the questions where they lost the most points against the best possible answer. Lenders must be able to tell declined applicants why, so this matters as much as accuracy.`,
  },
];

const GLOSSARY = [
  ['Probability of default (PD)', 'Out of 100 applicants like this one, how many are expected not to repay. 0.08 means about 8 in 100.'],
  ['Odds', 'Defaults compared with repayments. A PD of 0.20 is odds of 1 bad to 4 good.'],
  ['Bad rate', 'The share of approved loans that end up defaulting.'],
  ['Reason codes', 'The top questions that pulled the score down, in order. Also called adverse action reasons.'],
];

export default function App() {
  const card = useMemo(() => prepare(model), []);
  const range = useMemo(() => scoreRange(card), [card]);
  const [applicantScore, setApplicantScore] = useState(null);
  const onScore = useCallback((s) => setApplicantScore(s), []);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to the demo
      </a>
      <div className="banner" role="note">
        Learning project using public Kaggle data. Not a real lending system and not financial advice.
      </div>

      <header className="hero">
        <div className="container">
          <p className="eyebrow">Fintech portfolio · interactive demo</p>
          <h1>
            Credit Risk Scorecard <em>live</em>
          </h1>
          <p className="hero-lede">
            Type in a loan applicant and watch a real bank-style credit scorecard give them a score, a probability of
            default, an approve or decline decision, and the reasons why, all instantly in your browser.
          </p>
          <div className="hero-actions">
            <a className="btn btn-dark" href={REPO} target="_blank" rel="noreferrer">
              View the code on GitHub
            </a>
            <a className="btn btn-outline" href={PORTFOLIO}>
              Back to portfolio
            </a>
          </div>
          <nav className="jump" aria-label="On this page">
            <a href="#score">Score an applicant</a>
            <a href="#cutoff">Cut-off</a>
            <a href="#accuracy">How accurate</a>
            <a href="#how">How it works</a>
            <a href="#limits">Limits</a>
          </nav>
        </div>
      </header>

      <main id="main" className="container main">
        <ScoreSection card={card} range={range} onScore={onScore} />

        <CutoffSection applicantScore={applicantScore} />

        <section className="card section" id="accuracy" aria-labelledby="acc-title">
          <div className="section-head">
            <p className="eyebrow">Part 3 · Report card</p>
            <h2 id="acc-title">How good is the model?</h2>
            <p className="lede">
              Measured on the {t.rows.toLocaleString('en-US')} test-set loans, copied from the project's{' '}
              <code>reports/metrics.json</code>. {pct(t.default_rate)} of these loans defaulted.
            </p>
          </div>
          <div className="metric-grid">
            {METRICS.map((m) => (
              <div className="metric" key={m.name}>
                <span className="metric-name">{m.name}</span>
                <span className="metric-value">{m.value}</span>
                <p className="metric-meaning">{m.meaning}</p>
              </div>
            ))}
          </div>
          <p className="muted small metric-foot">
            Training AUC was {f4(metrics.train_auc)} against {f4(t.auc)} on test, so the model is not just memorising. A plain
            logistic regression without points scored {f4(metrics.baseline_test_auc)}: the readable points format costs very
            little accuracy.
          </p>
        </section>

        <section className="card section" id="how" aria-labelledby="how-title">
          <div className="section-head">
            <p className="eyebrow">For beginners</p>
            <h2 id="how-title">How it works</h2>
            <p className="lede">
              A scorecard is how many banks and lenders decide on personal loans. It is a points table: each answer on the
              application earns points, and a higher total means a safer borrower. Here is how this one was built.
            </p>
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="step-num" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <h3 className="h3 glossary-title">Words you will see</h3>
          <dl className="glossary">
            {GLOSSARY.map(([term, def]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{def}</dd>
              </div>
            ))}
          </dl>
          <p className="muted small">
            Two things were left out on purpose. Age, because it is a protected characteristic in many countries. The lender's
            own loan grade and interest rate, because the lender sets those after judging the risk, so using them would be
            circular.
          </p>
        </section>

        <section className="card section" id="limits" aria-labelledby="limits-title">
          <div className="section-head">
            <p className="eyebrow">Honesty</p>
            <h2 id="limits-title">What this is, and what it is not</h2>
          </div>
          <ul className="limits">
            <li>
              <strong>A learning project.</strong> It shows the method working. It is not used to lend real money.
            </li>
            <li>
              <strong>Public data of unclear origin.</strong> The{' '}
              <a href="https://www.kaggle.com/datasets/laotse/credit-risk-dataset" target="_blank" rel="noreferrer">
                Kaggle credit risk data set
              </a>{' '}
              does not say where the loans come from, the currency, or exactly how default was defined. It may be partly
              simulated.
            </li>
            <li>
              <strong>Only approved loans.</strong> We never see how rejected applicants would have behaved, so the model may be
              off for people very different from past borrowers.
            </li>
            <li>
              <strong>Every number is real.</strong> The scoring runs the project's saved scorecard in your browser. It was
              checked against the original Python code on all {metrics.data.clean_rows.toLocaleString('en-US')} loans: same
              groups, points, scores and decisions every time. The cut-off numbers are counted live from the test-set scores.
            </li>
          </ul>
        </section>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <p>Built by Blessed Masai</p>
          <p className="muted small">
            <a href={REPO} target="_blank" rel="noreferrer">
              Source code
            </a>{' '}
            · <a href={PORTFOLIO}>Portfolio</a>
          </p>
        </div>
      </footer>
    </>
  );
}

function pct(v) {
  return `${(v * 100).toFixed(2)}%`;
}
