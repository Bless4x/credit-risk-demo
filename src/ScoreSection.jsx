import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { scoreApplicant } from './lib/scorecard.js';
import { FEATURE_NAMES, HOME_LABELS, INTENT_LABELS, prettyBin, reasonSentence } from './lib/explain.js';
import ranges from './data/ranges.json';
import metrics from './data/metrics.json';

// The three presets are the real test-set applicants the project's own report
// uses as examples (10th, 50th and 90th percentile of score).
const [HIGH, MID, LOW] = metrics.examples;
const PRESETS = [
  { id: 'low', name: 'Low-risk applicant', example: LOW },
  { id: 'mid', name: 'Borderline', example: MID },
  { id: 'high', name: 'High-risk', example: HIGH },
];

function formFromInputs(inp) {
  return {
    person_income: String(inp.person_income),
    loan_amnt: String(inp.loan_amnt),
    person_home_ownership: inp.person_home_ownership,
    cb_person_default_on_file: inp.cb_person_default_on_file,
    loan_intent: inp.loan_intent,
    emp_missing: inp.person_emp_length === null,
    person_emp_length: inp.person_emp_length === null ? '3' : String(inp.person_emp_length),
  };
}

const LIMITS = {
  person_income: { min: ranges.person_income.min, max: ranges.person_income.max, sliderMax: ranges.person_income.p99, step: 100 },
  loan_amnt: { min: ranges.loan_amnt.min, max: ranges.loan_amnt.max, sliderMax: ranges.loan_amnt.max, step: 100 },
  person_emp_length: { min: ranges.person_emp_length.min, max: ranges.person_emp_length.max, sliderMax: ranges.person_emp_length.max, step: 1 },
};

function parseField(name, raw) {
  const lim = LIMITS[name];
  if (raw.trim() === '') return { error: 'Please enter a number.' };
  const v = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(v)) return { error: 'Please enter a number.' };
  if (v < lim.min || v > lim.max) {
    return { error: `Use a value from ${lim.min.toLocaleString('en-US')} to ${lim.max.toLocaleString('en-US')} (the range in the data).` };
  }
  return { value: v };
}

const fmt = (v) => Math.round(v).toLocaleString('en-US');
export const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

function NumberField({ name, label, hint, value, onChange, error, disabled, suffix }) {
  const id = useId();
  const lim = LIMITS[name];
  const num = Number(value.replace(/,/g, ''));
  const sliderVal = Number.isFinite(num) ? Math.min(Math.max(num, lim.min), lim.sliderMax) : lim.min;
  return (
    <div className={`field${disabled ? ' field-disabled' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      <div className="field-row">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          disabled={disabled}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={[hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(' ') || undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span className="field-suffix">{suffix}</span>}
      </div>
      <input
        type="range"
        className="range"
        aria-label={`${label} slider`}
        min={lim.min}
        max={lim.sliderMax}
        step={lim.step}
        value={sliderVal}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && (
        <p className="field-error" id={`${id}-err`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ScoreGauge({ score, cutoff, lo, hi }) {
  const pos = (v) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className="gauge" aria-hidden="true">
      <div className="gauge-track">
        <div className="gauge-decline" style={{ width: pos(cutoff) }} />
        <div className="gauge-cut" style={{ left: pos(cutoff) }}>
          <span>cut-off {cutoff}</span>
        </div>
        <div className="gauge-marker" style={{ left: pos(score) }} />
      </div>
      <div className="gauge-scale">
        <span>{lo} (riskiest possible)</span>
        <span>{hi} (safest possible)</span>
      </div>
    </div>
  );
}

export default function ScoreSection({ card, range, onScore }) {
  const cutoff = card.model.cutoff;
  const [form, setForm] = useState(() => formFromInputs(MID.inputs));
  const [preset, setPreset] = useState('mid');

  const parsed = {
    person_income: parseField('person_income', form.person_income),
    loan_amnt: parseField('loan_amnt', form.loan_amnt),
    person_emp_length: form.emp_missing ? { value: null } : parseField('person_emp_length', form.person_emp_length),
  };
  const hasError = Object.values(parsed).some((p) => p.error);

  const lastValid = useRef(null);
  const inputs = useMemo(() => {
    if (hasError) return lastValid.current;
    const income = parsed.person_income.value;
    const amount = parsed.loan_amnt.value;
    // The data stores the loan share of income rounded to 2 decimals; we do the same.
    const share = Math.round((amount / income) * 100) / 100;
    return {
      person_income: income,
      loan_amnt: amount,
      loan_percent_income: share,
      person_home_ownership: form.person_home_ownership,
      cb_person_default_on_file: form.cb_person_default_on_file,
      loan_intent: form.loan_intent,
      person_emp_length: parsed.person_emp_length.value,
    };
  }, [JSON.stringify(form), hasError]);
  if (!hasError) lastValid.current = inputs;

  const result = useMemo(() => scoreApplicant(card, inputs), [card, inputs]);
  const presetInfo = PRESETS.find((p) => p.id === preset);

  useEffect(() => onScore(result.score), [result.score, onScore]);

  // Screen-reader announcement, slightly delayed so typing is not interrupted on every key
  const [announce, setAnnounce] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      const top = result.reasons[0] ? ` Main reason: ${FEATURE_NAMES[result.reasons[0].feature]}.` : '';
      setAnnounce(
        `Score ${result.score} points. ${result.decision === 'APPROVE' ? 'Approve' : 'Decline'} at cut-off ${cutoff}. ` +
          `Probability of default ${pct(result.probabilityOfDefault)}.${top}`
      );
    }, 700);
    return () => clearTimeout(t);
  }, [result, cutoff]);

  const set = (key) => (val) => {
    setPreset(null);
    setForm((f) => ({ ...f, [key]: val }));
  };
  const loadPreset = (p) => {
    setPreset(p.id);
    setForm(formFromInputs(p.example.inputs));
  };

  // On small screens the result sits below the form, so a slim bar keeps the score in view while editing
  const formRef = useRef(null);
  const resultRef = useRef(null);
  const [formVisible, setFormVisible] = useState(false);
  const [resultVisible, setResultVisible] = useState(false);
  useEffect(() => {
    if (!formRef.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => (e.target === formRef.current ? setFormVisible : setResultVisible)(e.isIntersecting)),
      { threshold: 0.05 }
    );
    io.observe(formRef.current);
    io.observe(resultRef.current);
    return () => io.disconnect();
  }, []);

  const approve = result.decision === 'APPROVE';
  const gap = result.score - cutoff;
  const share = inputs.loan_percent_income;
  const maxShare = ranges.loan_percent_income.max;

  return (
    <section className="card section" id="score" aria-labelledby="score-title">
      <div className="section-head">
        <p className="eyebrow">Part 1 · Try it</p>
        <h2 id="score-title">Score an applicant</h2>
        <p className="lede">
          Change any answer and the score updates straight away. These are the seven things the model actually looks at,
          with the same allowed values as the data it learned from.
        </p>
      </div>

      <div className="presets" role="group" aria-label="Load an example applicant">
        <span className="presets-label">Load a real applicant from the test set:</span>
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`chip${preset === p.id ? ' chip-on' : ''}`}
            aria-pressed={preset === p.id}
            onClick={() => loadPreset(p)}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div className="score-grid">
        <form ref={formRef} className="applicant-form" onSubmit={(e) => e.preventDefault()} aria-label="Applicant details">
          <NumberField
            name="person_income"
            label="Annual income"
            hint="The data does not say which currency. The slider goes to 225,000; type any amount up to 2,039,784."
            value={form.person_income}
            onChange={set('person_income')}
            error={parsed.person_income.error}
          />
          <NumberField
            name="loan_amnt"
            label="Loan amount requested"
            hint="From 500 to 35,000, the range in the data."
            value={form.loan_amnt}
            onChange={set('loan_amnt')}
            error={parsed.loan_amnt.error}
          />
          <div className="derived" aria-live="off">
            <span className="derived-label">Loan as a share of income (worked out for you)</span>
            <strong>{share === undefined ? '-' : `${Math.round(share * 100)}%`}</strong>
            <span className="field-hint">
              Loan amount divided by income, rounded to 2 decimals as in the data.
              {share > maxShare && ` Higher than any loan in the data (max ${Math.round(maxShare * 100)}%).`}
            </span>
          </div>

          <div className="field">
            <label htmlFor="home">Home ownership</label>
            <select id="home" value={form.person_home_ownership} onChange={(e) => set('person_home_ownership')(e.target.value)}>
              {ranges.person_home_ownership.map((h) => (
                <option key={h} value={h}>
                  {HOME_LABELS[h] || h}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="intent">Purpose of the loan</label>
            <select id="intent" value={form.loan_intent} onChange={(e) => set('loan_intent')(e.target.value)}>
              {ranges.loan_intent.map((h) => (
                <option key={h} value={h}>
                  {INTENT_LABELS[h] || h}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="field radio-field">
            <legend>Has the credit bureau recorded a previous default?</legend>
            <div className="radio-row">
              {[
                ['N', 'No'],
                ['Y', 'Yes'],
              ].map(([v, l]) => (
                <label key={v} className="radio">
                  <input
                    type="radio"
                    name="cb_default"
                    value={v}
                    checked={form.cb_person_default_on_file === v}
                    onChange={() => set('cb_person_default_on_file')(v)}
                  />
                  <span>{l}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <NumberField
            name="person_emp_length"
            label="Years in current job"
            value={form.person_emp_length}
            onChange={set('person_emp_length')}
            error={parsed.person_emp_length.error}
            disabled={form.emp_missing}
            suffix="years"
          />
          <label className="check">
            <input type="checkbox" checked={form.emp_missing} onChange={(e) => set('emp_missing')(e.target.checked)} />
            <span>Applicant left this blank (about {Math.round(ranges.person_emp_length.missing_share * 1000) / 10}% did in the data)</span>
          </label>
        </form>

        <div ref={resultRef} className="result" id="result" aria-labelledby="result-title">
          <h3 id="result-title" className="sr-only">
            Result
          </h3>
          {hasError && <p className="stale-note">Fix the highlighted field to update. Showing the last valid result.</p>}
          <div className="result-top">
            <div className="score-box">
              <span className="score-label">Score</span>
              <span className="score-num">{result.score}</span>
              <span className="score-unit">points</span>
            </div>
            <div className={`decision ${approve ? 'decision-yes' : 'decision-no'}`}>
              <span className="decision-icon" aria-hidden="true">
                {approve ? '✓' : '✕'}
              </span>
              <div>
                <strong>{approve ? 'Approve' : 'Decline'}</strong>
                <span>
                  {gap >= 0 ? `${gap} point${gap === 1 ? '' : 's'} above` : `${-gap} point${gap === -1 ? '' : 's'} below`} the cut-off of {cutoff}
                </span>
              </div>
            </div>
          </div>
          <ScoreGauge score={result.score} cutoff={cutoff} lo={range.lo} hi={range.hi} />

          <div className="pd-row">
            <div>
              <span className="pd-num">{pct(result.probabilityOfDefault)}</span>
              <span className="pd-label">probability of default</span>
            </div>
            <p>
              Out of 100 applicants who look like this one, the model expects about{' '}
              <strong>{Math.round(result.probabilityOfDefault * 100)}</strong> not to repay.
            </p>
          </div>

          {presetInfo && (
            <p className="preset-note">
              This is a real applicant from the test set. The project's own report scored them{' '}
              <strong>{presetInfo.example.score}</strong>
              {presetInfo.example.score === result.score ? ', the same as here' : ''}. In real life they{' '}
              <strong>{presetInfo.example.actual_outcome === 1 ? 'defaulted' : 'repaid'}</strong>
              {presetInfo.example.actual_outcome === 0 && result.decision === 'DECLINE'
                ? ': a scorecard is right about groups, not certain about each person.'
                : '.'}
            </p>
          )}

          <h4 className="h4">Top reasons the score is lower</h4>
          {result.reasons.length ? (
            <ol className="reasons">
              {result.reasons.map((r) => (
                <li key={r.feature}>
                  <p className="reason-text">{reasonSentence(r)}</p>
                  <p className="reason-pts">
                    Lost <strong>{r.points_lost}</strong> points: earned {r.points} of a possible {r.max_points}.
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">None: this applicant is in the best group for every question.</p>
          )}
        </div>
      </div>

      <div className="breakdown">
        <h3 className="h3">Where the points come from</h3>
        <p className="muted small">
          Each answer falls into a group (a "bin") and earns a fixed number of points. The score is simply the sum. The bar shows
          points earned out of the best possible for that question.
        </p>
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Points earned for each question</caption>
            <thead>
              <tr>
                <th scope="col">Question</th>
                <th scope="col">Applicant's group</th>
                <th scope="col" className="num">
                  Points
                </th>
                <th scope="col" className="num col-best">
                  Best possible
                </th>
                <th scope="col" className="bar-col">
                  <span className="sr-only">Share of best possible</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r) => (
                <tr key={r.feature}>
                  <th scope="row">{FEATURE_NAMES[r.feature]}</th>
                  <td>{prettyBin(r.feature, r.bin)}</td>
                  <td className="num">
                    <strong>{r.points}</strong>
                    <span className="of-max muted"> / {r.maxPoints}</span>
                  </td>
                  <td className="num muted col-best">{r.maxPoints}</td>
                  <td className="bar-col">
                    <span className="pts-bar" aria-hidden="true">
                      <span style={{ width: `${(r.points / r.maxPoints) * 100}%` }} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total score</th>
                <td />
                <td className="num">
                  <strong>{result.score}</strong>
                  <span className="of-max muted"> / {range.hi}</span>
                </td>
                <td className="num muted col-best">{range.hi}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className={`mini-bar${formVisible && !resultVisible ? ' mini-bar-show' : ''}`} aria-hidden="true">
        <span className="mini-score">{result.score}</span>
        <span className="mini-pts">points</span>
        <span className={`mini-dec ${approve ? 'decision-yes' : 'decision-no'}`}>
          {approve ? '✓ Approve' : '✕ Decline'}
        </span>
        <span className="mini-pd">PD {pct(result.probabilityOfDefault)}</span>
        <a href="#result" tabIndex={-1}>
          Details
        </a>
      </div>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </p>
    </section>
  );
}
