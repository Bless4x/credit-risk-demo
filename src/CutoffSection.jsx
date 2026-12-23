import { useEffect, useId, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import dist from './data/test_scores.json';
import metrics from './data/metrics.json';
import { pct } from './ScoreSection.jsx';

const ROWS = dist.rows;
const BADS = dist.bads;
const GOODS = ROWS - BADS;
const MIN = dist.by_score[0][0];
const MAX = dist.by_score[dist.by_score.length - 1][0] + 1; // one above the top score = approve nobody
const SAVED_CUTOFF = metrics.cutoff;

// Same arithmetic as credit_risk.metrics.cutoff_table: approve if score >= cut-off.
function atCutoff(c) {
  let approved = 0;
  let badsAppr = 0;
  for (const [s, n, b] of dist.by_score) {
    if (s >= c) {
      approved += n;
      badsAppr += b;
    }
  }
  const goodsAppr = approved - badsAppr;
  return {
    cutoff: c,
    approved,
    approvalRate: approved / ROWS,
    badRate: approved ? badsAppr / approved : null,
    badsApproved: badsAppr,
    badsCaught: 1 - badsAppr / BADS,
    goodsTurnedAway: 1 - goodsAppr / GOODS,
    profit: goodsAppr * 1 - badsAppr * 5,
  };
}

const CURVE = Array.from({ length: MAX - MIN + 1 }, (_, i) => {
  const r = atCutoff(MIN + i);
  return { cutoff: r.cutoff, approval: r.approvalRate * 100, badRate: r.badRate === null ? null : r.badRate * 100 };
});

// Score histogram in 10-point bands
const BANDS = (() => {
  const out = new Map();
  for (const [s, n, b] of dist.by_score) {
    const k = Math.floor(s / 10) * 10;
    const row = out.get(k) || { band: k, repaid: 0, defaulted: 0 };
    row.repaid += n - b;
    row.defaulted += b;
    out.set(k, row);
  }
  return [...out.values()].sort((a, b) => a.band - b.band);
})();

const INK = '#2f2a24';
const GOLD = '#a87c1f';
const RED = '#b4533a';

function ChartTip({ active, payload, label, kind }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div className="tt-title">{kind === 'band' ? `Scores ${label} to ${label + 9}` : `Cut-off ${label}`}</div>
      {payload.map((p) => (
        <div className="tt-row" key={p.dataKey}>
          <span className="tt-dot" style={{ background: p.color }} />
          <span className="tt-label">{p.name}</span>
          <span className="tt-val">
            {kind === 'band' ? p.value.toLocaleString('en-US') : p.value === null ? '-' : `${p.value.toFixed(1)}%`}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function CutoffSection({ applicantScore }) {
  const id = useId();
  const [cutoff, setCutoff] = useState(SAVED_CUTOFF);
  const r = useMemo(() => atCutoff(cutoff), [cutoff]);
  const saved = metrics.cutoff_test;
  const matchesReport = cutoff === SAVED_CUTOFF && r.approved === saved.approved;

  const [announce, setAnnounce] = useState('');
  useEffect(() => {
    const t = setTimeout(
      () =>
        setAnnounce(
          `Cut-off ${cutoff}: approves ${pct(r.approvalRate)} of applicants; ` +
            (r.badRate === null ? 'nobody is approved.' : `${pct(r.badRate)} of approved loans default.`)
        ),
      600
    );
    return () => clearTimeout(t);
  }, [cutoff, r]);

  const applicantApproved = applicantScore !== null && applicantScore >= cutoff;

  return (
    <section className="card section" id="cutoff" aria-labelledby="cutoff-title">
      <div className="section-head">
        <p className="eyebrow">Part 2 · Choose a cut-off</p>
        <h2 id="cutoff-title">Where should the bank draw the line?</h2>
        <p className="lede">
          A <strong>cut-off</strong> is the pass mark: approve anyone at or above it. Move the slider to see what would have
          happened to the {ROWS.toLocaleString('en-US')} test-set loans, which the model never saw while it was being built.
          Lower the bar and you lend to more people but more of them default. Raise it and the loans are safer, but you turn
          good customers away.
        </p>
      </div>

      <div className="cutoff-control">
        <label htmlFor={id} className="cutoff-label">
          Cut-off: <strong>{cutoff}</strong> points
        </label>
        <input
          id={id}
          type="range"
          className="range range-lg"
          min={MIN}
          max={MAX}
          step={1}
          value={cutoff}
          aria-valuetext={`${cutoff} points`}
          onChange={(e) => setCutoff(Number(e.target.value))}
        />
        <div className="cutoff-scale" aria-hidden="true">
          <span>{MIN}: approve everyone</span>
          <span>{MAX}: approve nobody</span>
        </div>
        <div className="cutoff-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setCutoff((c) => Math.max(MIN, c - 1))}>
            − 1 point
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setCutoff((c) => Math.min(MAX, c + 1))}>
            + 1 point
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setCutoff(SAVED_CUTOFF)}
            disabled={cutoff === SAVED_CUTOFF}
          >
            Reset to the project's {SAVED_CUTOFF}
          </button>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <span className="stat-num">{pct(r.approvalRate)}</span>
          <span className="stat-label">of applicants approved</span>
          <span className="stat-sub">
            {r.approved.toLocaleString('en-US')} of {ROWS.toLocaleString('en-US')}
          </span>
        </div>
        <div className="stat">
          <span className="stat-num">{r.badRate === null ? '-' : pct(r.badRate)}</span>
          <span className="stat-label">of approved loans default</span>
          <span className="stat-sub">vs {pct(BADS / ROWS)} if everyone were approved</span>
        </div>
        <div className="stat">
          <span className="stat-num">{pct(r.badsCaught)}</span>
          <span className="stat-label">of future defaulters turned away</span>
          <span className="stat-sub">
            {(BADS - r.badsApproved).toLocaleString('en-US')} of {BADS.toLocaleString('en-US')}
          </span>
        </div>
        <div className="stat">
          <span className="stat-num">{pct(r.goodsTurnedAway)}</span>
          <span className="stat-label">of good borrowers turned away</span>
          <span className="stat-sub">people who would have repaid</span>
        </div>
        <div className="stat">
          <span className="stat-num">{r.profit.toLocaleString('en-US')}</span>
          <span className="stat-label">illustrative profit units</span>
          <span className="stat-sub">+1 per repaid loan, −5 per default (an assumption)</span>
        </div>
      </div>

      <p className="cutoff-notes">
        {matchesReport && (
          <>
            At {SAVED_CUTOFF} these numbers match the project's report exactly ({saved.approved.toLocaleString('en-US')} approved,{' '}
            {pct(saved.bad_rate_approved, 2)} bad rate). The project picked {SAVED_CUTOFF} on a separate validation set using
            the +1 / −5 profit rule.{' '}
          </>
        )}
        {applicantScore !== null && (
          <>
            The applicant you scored above ({applicantScore} points) would be{' '}
            <strong>{applicantApproved ? 'approved' : 'declined'}</strong> at a cut-off of {cutoff}.
          </>
        )}
      </p>

      <div className="chart-grid">
        <figure className="chart-fig">
          <figcaption>
            <strong>The trade-off.</strong> Solid line: share of applicants approved. Dashed line: share of approved loans that
            default.
          </figcaption>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={CURVE} margin={{ top: 10, right: 16, bottom: 22, left: 0 }}>
                <CartesianGrid stroke="#e9e6df" vertical={false} />
                <XAxis
                  dataKey="cutoff"
                  type="number"
                  domain={[MIN, MAX]}
                  ticks={[400, 450, 500, 550, 600]}
                  tick={{ fontSize: 12, fill: '#5d574e' }}
                  label={{ value: 'Cut-off (points)', position: 'insideBottom', offset: -12, fontSize: 12, fill: '#5d574e' }}
                />
                <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 12, fill: '#5d574e' }} width={46} />
                <Tooltip content={<ChartTip kind="line" />} />
                <Legend verticalAlign="top" height={28} iconType="plainline" wrapperStyle={{ fontSize: 13 }} />
                <ReferenceLine x={cutoff} stroke={GOLD} strokeWidth={2} />
                <Line type="stepAfter" dataKey="approval" name="Approved" stroke={INK} strokeWidth={2.5} dot={false} isAnimationActive={false} />
                <Line
                  type="stepAfter"
                  dataKey="badRate"
                  name="Bad rate among approved"
                  stroke={RED}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </figure>

        <figure className="chart-fig">
          <figcaption>
            <strong>Who scored what.</strong> Test-set loans in 10-point score bands, split by what really happened. Defaulters
            (top of each bar) bunch at low scores. The gold line marks the band that holds the cut-off.
          </figcaption>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={BANDS} margin={{ top: 10, right: 16, bottom: 22, left: 0 }} barCategoryGap={1}>
                <CartesianGrid stroke="#e9e6df" vertical={false} />
                <XAxis
                  dataKey="band"
                  tick={{ fontSize: 12, fill: '#5d574e' }}
                  interval="preserveStartEnd"
                  minTickGap={14}
                  label={{ value: 'Score band (points)', position: 'insideBottom', offset: -12, fontSize: 12, fill: '#5d574e' }}
                />
                <YAxis tick={{ fontSize: 12, fill: '#5d574e' }} width={46} />
                <Tooltip content={<ChartTip kind="band" />} cursor={{ fill: 'rgba(214,178,94,.15)' }} />
                <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 13 }} />
                <ReferenceLine x={Math.floor(cutoff / 10) * 10} stroke={GOLD} strokeWidth={2} />
                <Bar dataKey="repaid" name="Repaid" stackId="a" fill={INK} isAnimationActive={false} />
                <Bar dataKey="defaulted" name="Defaulted" stackId="a" fill={RED} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </figure>
      </div>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </p>
    </section>
  );
}
