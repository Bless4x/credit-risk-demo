// Plain-English wording for the scorecard's bins and reason codes.
// The numbers themselves always come from the scorecard; this file only words them.

export const FEATURE_NAMES = {
  loan_percent_income: 'Loan as a share of income',
  person_income: 'Annual income',
  person_home_ownership: 'Home ownership',
  cb_person_default_on_file: 'Previous default on credit file',
  loan_intent: 'Purpose of the loan',
  loan_amnt: 'Loan amount',
  person_emp_length: 'Years in current job',
};

export const HOME_LABELS = {
  RENT: 'Renting',
  OWN: 'Owns the home outright',
  MORTGAGE: 'Paying a mortgage',
  OTHER: 'Other arrangement',
};

export const INTENT_LABELS = {
  DEBTCONSOLIDATION: 'Paying off other debts',
  EDUCATION: 'Education',
  HOMEIMPROVEMENT: 'Home improvement',
  MEDICAL: 'Medical bills',
  PERSONAL: 'Personal use',
  VENTURE: 'Starting or growing a business',
};

const fmtNum = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const fmtPct = (v) => `${Math.round(Number(v) * 100)}%`;

// "(48996, 55000]" -> "48,996 to 55,000"; percentages for the loan share.
export function prettyBin(feature, label) {
  if (feature === 'person_home_ownership') {
    return label === 'RENT + OTHER' ? 'Renting or other' : HOME_LABELS[label] || label;
  }
  if (feature === 'loan_intent') return INTENT_LABELS[label] || label;
  if (feature === 'cb_person_default_on_file') return label === 'Y' ? 'Yes' : label === 'N' ? 'No' : label;
  if (label === 'Missing') return 'Not given';
  if (label === '(unseen value)') return 'Not seen in training';
  if (feature === 'person_emp_length' && label === '<= 0') return '0 years';
  const f = feature === 'loan_percent_income' ? fmtPct : fmtNum;
  const unit = feature === 'person_emp_length' ? ' yrs' : '';
  let m = label.match(/^<= (.+)$/);
  if (m) return `Up to ${f(m[1])}${unit}`;
  m = label.match(/^> (.+)$/);
  if (m) return `Over ${f(m[1])}${unit}`;
  m = label.match(/^\((.+), (.+)\]$/);
  if (m) return `Over ${f(m[1])}, up to ${f(m[2])}${unit}`;
  return label;
}

// One plain sentence per reason code.
export function reasonSentence(reason) {
  const { feature, applicant_bin: bin } = reason;
  const band = prettyBin(feature, bin).toLowerCase();
  switch (feature) {
    case 'loan_percent_income':
      return `The loan is a big slice of yearly income (${band}). In the data, people who borrowed a larger share of their income defaulted more often.`;
    case 'person_income':
      return `Annual income is in a lower band (${band}). Higher earners defaulted less often.`;
    case 'person_home_ownership':
      return bin === 'MORTGAGE'
        ? 'Paying a mortgage. People who own their home outright defaulted least often.'
        : 'Renting (or another arrangement). Renters defaulted more often than home owners.';
    case 'cb_person_default_on_file':
      return 'The credit bureau file shows a previous default. Past missed payments are a warning sign.';
    case 'loan_intent':
      return `Loans for this purpose (${band}) defaulted more often in the data than business or education loans.`;
    case 'loan_amnt':
      return `The loan amount is on the larger side (${band}). Bigger loans defaulted a little more often.`;
    case 'person_emp_length':
      return bin === 'Missing'
        ? 'Years in current job was left blank. Applicants who left it blank defaulted more often.'
        : `Fairly short time in the current job (${band}). Longer employment came with fewer defaults.`;
    default:
      return `${FEATURE_NAMES[feature] || feature}: ${band}.`;
  }
}
