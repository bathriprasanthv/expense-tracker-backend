const FINANCIAL_TOOLS = [
  {
    name: 'getIncomeSummary',
    description: 'Fetch the authenticated user income summary, sources, monthly history, and data availability from MySQL.',
    parameters: {
      type: 'object',
      properties: {
        months: { type: 'integer', description: 'Optional number of recent months to analyze (1-36)', minimum: 1, maximum: 36 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'getExpensesByCategory',
    description: 'Fetch total expenses, category-wise breakdown, monthly trends, and whether expense records exist.',
    parameters: {
      type: 'object',
      properties: {
        months: { type: 'integer', description: 'Optional number of recent months to analyze (1-36)', minimum: 1, maximum: 36 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'getAssets',
    description: 'Fetch physical assets (gold, silver, property, vehicles) and financial investments with current and purchase values.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'getLiabilities',
    description: 'Fetch outstanding loans, loan types, monthly EMIs, balances, and interest rates.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'getInsurancePolicies',
    description: 'Fetch active and pending insurance policies, cover amounts, premiums, and renewal dates.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'getSavings',
    description: 'Fetch savings account balances, monthly savings entries, and emergency fund records.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'getHealthScore',
    description: 'Fetch the user Financial Health Score (0-100), factor breakdown, positive/negative factors, and missing data.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'getUserProfile',
    description: 'Fetch user financial preferences: age, dependents, risk appetite, financial goals, investment horizon, and emergency fund target months.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'runScenario',
    description: 'Simulate a financial scenario (e.g., salary stops for N months, expenses increase by X%, EMI increase, savings change, or extra investment) using real DB figures.',
    parameters: {
      type: 'object',
      properties: {
        salaryStopMonths: { type: 'integer', minimum: 0, maximum: 24, description: 'Number of months salary stops (e.g. 6)' },
        expenseChangePct: { type: 'number', minimum: -80, maximum: 200, description: 'Percentage change in monthly expenses (e.g. 10 for +10%)' },
        emiChangeAmount: { type: 'number', minimum: -500000, maximum: 500000, description: 'Monthly EMI change in INR' },
        extraMonthlyInvestment: { type: 'number', minimum: 0, maximum: 5000000, description: 'Additional monthly investment in INR' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'forecastNetWorth',
    description: 'Project future net worth over N months under conservative, base/moderate, and optimistic assumptions.',
    parameters: {
      type: 'object',
      properties: {
        months: { type: 'integer', minimum: 3, maximum: 120, description: 'Forecast horizon in months (default 12)' },
      },
      additionalProperties: false,
    },
  },
];

const ALLOWED_TOOL_NAMES = new Set(FINANCIAL_TOOLS.map((t) => t.name));

module.exports = { FINANCIAL_TOOLS, ALLOWED_TOOL_NAMES };
