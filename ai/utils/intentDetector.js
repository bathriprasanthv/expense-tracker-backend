const GREETING_RE = /^(hi|hello|hey|namaste|good morning|good afternoon|good evening|hii+|yo|hola)[\s!?.]*$/i;

const INTENT_RULES = [
  { intent: 'investing', keywords: ['invest', 'investment', 'sip', 'mutual fund', 'index fund', 'nifty', 'stock', 'equity', 'ppf', 'epf', 'nps', 'fixed deposit', 'fd', 'rd', 'recurring deposit', 'gold', 'bond', 'portfolio', 'allocate', 'allocation'] },
  { intent: 'emergency', keywords: ['salary stop', 'job loss', 'lose my job', 'emergency', 'runway', 'rainy day', '6 months', 'six months', 'buffer'] },
  { intent: 'insurance', keywords: ['insurance', 'term', 'health cover', 'policy', 'policies', 'mediclaim', 'premium', 'irdai'] },
  { intent: 'loans', keywords: ['loan', 'emi', 'prepay', 'prepayment', 'debt', 'interest rate', 'credit card', 'avalanche', 'snowball', 'refinance'] },
  { intent: 'expenses', keywords: ['expense', 'expenses', 'spend', 'spending', 'category', 'categories', 'reduce', 'cut', 'budget', 'overspend', 'increase by'] },
  { intent: 'networth', keywords: ['net worth', 'networth', 'forecast', 'projection', 'asset', 'assets', 'wealth'] },
  { intent: 'health_score', keywords: ['health score', 'financial health', 'score'] },
  { intent: 'general_finance', keywords: ['save', 'saving', 'savings', 'income', 'salary', 'tax', '80c', '80d', 'retire', 'retirement', 'goal', 'money', 'finance', 'financial', 'rupee', 'inr'] },
];

function isLikelyNonsense(text) {
  const q = String(text || '').trim();
  if (q.length < 2) return true;
  if (!/[a-zA-Z]{2,}/.test(q)) return true;
  // Long random consonant/symbol strings with no spaces or vowels
  const words = q.split(/\s+/);
  if (words.length <= 2 && words.every((w) => w.length > 10 && !/[aeiou]/i.test(w))) return true;
  return false;
}

function detectIntent(question) {
  const q = String(question || '').trim();
  if (GREETING_RE.test(q)) return 'greeting';
  if (isLikelyNonsense(q)) return 'unsupported';

  const lower = q.toLowerCase();
  for (const rule of INTENT_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.intent;
    }
  }

  return 'unsupported';
}

module.exports = { detectIntent };
