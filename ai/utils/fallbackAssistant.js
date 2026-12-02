const { detectIntent } = require('./intentDetector');
const { executeTool } = require('../tools/toolExecutor');

const formatINR = (num) => {
  const n = Math.round(Number(num) || 0);
  const abs = Math.abs(n).toLocaleString('en-IN');
  return n < 0 ? `-₹${abs}` : `₹${abs}`;
};

const DISCLAIMER =
  'Educational financial guidance only. This is not personalized advice from a SEBI-registered investment adviser or IRDAI-registered insurance intermediary. Investment decisions involve risk.';

async function generateFallbackResponse(question, userId) {
  const intent = detectIntent(question);
  const toolsCalled = [];

  const callTool = async (name, args = {}) => {
    const data = await executeTool(name, args, userId);
    toolsCalled.push({ name, args, summary: data });
    return data;
  };

  if (intent === 'greeting') {
    return {
      intent,
      answer:
        'Hello! I am your Digital Asset Tracker assistant (running in rules-based mode). You can ask me about investing in India, reducing expenses, emergency funds, insurance coverage, loan prepayment, or your Financial Health Score.',
      toolsUsed: [],
      calculations: [],
      assumptions: [],
      missingInformation: [],
    };
  }

  if (intent === 'unsupported') {
    return {
      intent,
      answer:
        'I could not clearly understand that question as a personal finance query. Could you rephrase it? For example, you can ask:\n- "What can I invest in?"\n- "How do I reduce my expenses?"\n- "Do I need more insurance?"\n- "Should I prepay my loan?"',
      toolsUsed: [],
      calculations: [],
      assumptions: [],
      missingInformation: [],
    };
  }

  if (intent === 'investing') {
    const [profile, income, expenses, savings, loans, assets] = await Promise.all([
      callTool('getUserProfile'),
      callTool('getIncomeSummary'),
      callTool('getExpensesByCategory'),
      callTool('getSavings'),
      callTool('getLiabilities'),
      callTool('getAssets'),
    ]);

    const missing = [];
    if (!income.dataAvailable) missing.push('Monthly income');
    if (!expenses.dataAvailable) missing.push('Monthly expenses (expenses have not been recorded yet)');
    if (!profile.age) missing.push('Age');

    const lines = ['### Educational Investment Options for India (Rules-Based Guidance)', ''];

    if (!expenses.dataAvailable) {
      lines.push(
        '**Data Check:** Your expenses have not been recorded yet, so your real monthly investable surplus cannot be calculated reliably yet. [Add Expense](/income-expenses?tab=expenses&add=1)',
        ''
      );
    } else if (income.dataAvailable) {
      const surplus = income.monthlyIncome - (expenses.monthlyTrends?.slice(-1)[0]?.amount || expenses.totalExpenses || 0);
      lines.push(
        `**Your Snapshot:** Monthly Income: **${formatINR(income.monthlyIncome)}**, Savings Recorded: **${formatINR(savings.totalRecordedSavings)}**, Existing Assets: **${formatINR(assets.totalAssetValue)}**, Outstanding Loans: **${formatINR(loans.totalOutstanding)}**.`,
        surplus > 0
          ? `Estimated latest monthly surplus before EMIs: **${formatINR(surplus)}** (Risk appetite: **${profile.riskAppetite}**, Horizon: **${profile.investmentHorizon}**).`
          : 'Your latest expenses meet or exceed income, so stabilizing cashflow and emergency reserves comes first.',
        ''
      );
    }

    lines.push(
      'Before allocating to market-linked assets, ensure an **Emergency Fund** (6 months of expenses in a high-yield savings account or liquid fund) and adequate health/term insurance.',
      '',
      '| Option | Purpose | Risk | Liquidity | Horizon |',
      '|---|---|---|---|---|',
      '| **Emergency Fund / Liquid Fund** | Safety buffer | Very Low | High | Immediate |',
      '| **Fixed / Recurring Deposits (FD/RD)** | Capital safety & short goals | Low | Moderate–High | 6m – 5 yrs |',
      '| **EPF / PPF** | Tax-advantaged retirement/debt | Very Low | Low (lock-in) | 5 – 15 yrs |',
      '| **NPS** | Long-term retirement corpus | Low–Moderate | Low (lock-in) | Until 60 |',
      '| **Index Funds (Nifty 50 / Sensex)** | Low-cost equity growth | Moderate–High | High (T+2) | 5+ yrs |',
      '| **Mutual Funds (SIP)** | Diversified goal-based wealth | Moderate–High | High | 3 – 7+ yrs |',
      '| **Gold (ETF / SGB) & Govt Bonds** | Inflation hedge / stability | Low–Moderate | Moderate–High | 3 – 8 yrs |',
      '',
      missing.length > 0
        ? `**Clarifying Question:** What is your primary financial goal and target timeline (e.g., emergency reserve in 1 year vs wealth building over 5+ years)?`
        : '',
      '',
      `*${DISCLAIMER}*`
    );

    return {
      intent,
      answer: lines.filter((l) => l !== undefined).join('\n'),
      toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Check cashflow, reserves, debt, and risk profile before discussing investment categories' })),
      calculations: ['Checked income vs expense availability before estimating surplus'],
      assumptions: ['No allocation % invented because personalized allocation depends on confirmed expenses and goals'],
      missingInformation: missing,
    };
  }

  if (intent === 'expenses') {
    const [expenses, income] = await Promise.all([
      callTool('getExpensesByCategory'),
      callTool('getIncomeSummary'),
    ]);

    if (!expenses.dataAvailable) {
      return {
        intent,
        answer:
          '### Expense Analysis (Rules-Based Guidance)\n\n' +
          'Your expenses have not been recorded yet, so I cannot analyze your spending categories or compute a real savings rate.\n\n' +
          '**Next Step:** Start by logging your rent, groceries, utilities, and discretionary spends on [Income & Expenses](/income-expenses?tab=expenses&add=1) so we can identify your top cost drivers.\n\n' +
          'Practical starting habits:\n- Track every UPI/card spend for 30 days.\n- Separate fixed needs (rent, EMIs) from variable wants (dining, shopping).\n- Review recurring subscriptions monthly.',
        toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Check recorded expense categories and income' })),
        calculations: [],
        assumptions: [],
        missingInformation: ['Expenses have not been recorded yet.'],
      };
    }

    const top = expenses.categories.slice(0, 3);
    const topList = top
      .map((c) => `- **${c.category}**: ${formatINR(c.amount)} (15% trim saves ~${formatINR(c.amount * 0.15)})`)
      .join('\n');

    return {
      intent,
      answer:
        `### Expense Reduction Analysis (Rules-Based Guidance)\n\n` +
        `Your total recorded expenses over the analyzed period are **${formatINR(expenses.totalExpenses)}**${income.dataAvailable ? ` against monthly income of **${formatINR(income.monthlyIncome)}**` : ''}.\n\n` +
        `**Top Spending Categories:**\n${topList || '- No categorized breakdown available.'}\n\n` +
        `Focus on trimming your largest discretionary categories first and auditing recurring bills.`,
      toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Analyze category-wise spending and monthly income' })),
      calculations: ['15% reduction estimate on top spending categories'],
      assumptions: ['Assumes recorded categories reflect typical monthly spending'],
      missingInformation: [],
    };
  }

  if (intent === 'insurance') {
    const [policies, income, loans, profile] = await Promise.all([
      callTool('getInsurancePolicies'),
      callTool('getIncomeSummary'),
      callTool('getLiabilities'),
      callTool('getUserProfile'),
    ]);

    const annualIncome = income.dataAvailable ? income.monthlyIncome * 12 : 0;
    const recommendedTerm = annualIncome > 0 ? annualIncome * 10 : null;
    const hasHealth = policies.policies.some((p) => p.policyType === 'Health Insurance' && p.status === 'Active');
    const hasTerm = policies.policies.some((p) => (p.policyType === 'Term Insurance' || p.policyType === 'Life Insurance') && p.status === 'Active');

    const lines = [
      '### Insurance Coverage Review (Rules-Based Guidance)',
      '',
      `You currently have **${policies.activePoliciesCount} active policy/policies** with total cover of **${formatINR(policies.totalActiveCover)}**.`,
      '',
      `- **Health Insurance:** ${hasHealth ? 'Active policy recorded.' : 'No active Health Insurance recorded. In India, a minimum ₹10L individual / ₹20L family floater is commonly recommended to protect savings.'}`,
      `- **Term Life Insurance:** ${hasTerm ? 'Active term/life policy recorded.' : recommendedTerm ? `No active Term Insurance recorded. A common benchmark is 10–15× annual income (~${formatINR(recommendedTerm)}+) plus outstanding loans (${formatINR(loans.totalOutstanding)}).` : 'No active Term Insurance recorded (add your income to estimate a 10–15× cover benchmark).'}`,
      '',
      profile.dependents === null
        ? '**Clarifying Question:** How many financial dependents do you have?'
        : `**Profile Note:** Dependents recorded: ${profile.dependents}.`,
      '',
      `*${DISCLAIMER}*`,
    ];

    return {
      intent,
      answer: lines.join('\n'),
      toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Inspect active policies, annual income, liabilities, and dependents' })),
      calculations: recommendedTerm ? ['Term benchmark = 10× annual income'] : [],
      assumptions: ['Uses standard Indian coverage benchmarks (10–15× annual income for term life, ₹10L+ health)'],
      missingInformation: [
        ...(!income.dataAvailable ? ['Annual income'] : []),
        ...(profile.dependents === null ? ['Number of dependents'] : []),
      ],
    };
  }

  if (intent === 'loans') {
    const [loans, savings, income] = await Promise.all([
      callTool('getLiabilities'),
      callTool('getSavings'),
      callTool('getIncomeSummary'),
    ]);

    if (!loans.dataAvailable) {
      return {
        intent,
        answer:
          '### Loan & Prepayment Guidance (Rules-Based Guidance)\n\n' +
          'You have no loans or liabilities recorded in the database. If you have a home, vehicle, personal loan, or credit card dues, add them in [Insurance & Loans](/insurance-loans?tab=loans&add=1) to analyze EMI burden and prepayment savings.\n\n' +
          `*${DISCLAIMER}*`,
        toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Check outstanding loans and EMIs' })),
        calculations: [],
        assumptions: [],
        missingInformation: ['No loan records found.'],
      };
    }

    const emiPct = income.dataAvailable && income.monthlyIncome > 0
      ? Math.round((loans.totalMonthlyEmi / income.monthlyIncome) * 100)
      : null;

    return {
      intent,
      answer:
        `### Loan Prepayment Analysis (Rules-Based Guidance)\n\n` +
        `Total Outstanding Debt: **${formatINR(loans.totalOutstanding)}** | Monthly EMIs: **${formatINR(loans.totalMonthlyEmi)}**${emiPct !== null ? ` (**${emiPct}%** of monthly income)` : ''}.\n\n` +
        `**How to decide whether to prepay:**\n` +
        `1. **Emergency Fund First:** Keep at least 6 months of essential expenses in liquid reserves (current Emergency Fund: **${formatINR(savings.emergencyFundTotal)}**) before making lump-sum prepayments.\n` +
        `2. **High-Interest Debt Priority (Avalanche):** Target credit card dues or personal loans (>11–12% interest) before low-rate home loans.\n` +
        `3. **Check Prepayment Penalties & Tax Impact:** Floating-rate home loans in India typically have zero prepayment penalty, whereas fixed-rate loans may charge a fee.\n\n` +
        `*${DISCLAIMER}*`,
      toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Check loan balances, EMIs, emergency reserves, and income' })),
      calculations: emiPct !== null ? [`EMI-to-income = ${emiPct}%`] : [],
      assumptions: ['Compares debt interest burden against liquidity safety'],
      missingInformation: [],
    };
  }

  if (intent === 'emergency') {
    const scenario = await callTool('runScenario', { salaryStopMonths: 6 });
    if (!scenario.sufficientData) {
      return {
        intent,
        answer:
          '### 6-Month Salary Stop Simulation (Rules-Based Guidance)\n\n' +
          'Your expenses have not been recorded yet, so I cannot calculate your monthly burn rate or 6-month emergency runway accurately.\n\n' +
          '**Next Step:** Add your monthly expenses in [Income & Expenses](/income-expenses?tab=expenses&add=1) and emergency savings in [Savings](/savings) to run this simulation.',
        toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Run 6-month salary stop stress test' })),
        calculations: [],
        assumptions: [],
        missingInformation: scenario.missingInformation || ['Monthly expenses'],
      };
    }

    const imp = scenario.impactSummary;
    return {
      intent,
      answer:
        `### 6-Month Salary Stop Simulation (Rules-Based Guidance)\n\n` +
        `- **Monthly Outflow (Expenses + EMIs):** ${formatINR(imp.monthlyOutflowDuringStop)}\n` +
        `- **6-Month Reserve Needed:** ${formatINR(imp.totalReserveRequired)}\n` +
        `- **Current Liquid Reserves:** ${formatINR(imp.currentLiquidReserve)} (${imp.runwayMonths ?? 0} months runway)\n` +
        (imp.shortfall > 0
          ? `- **Projected Shortfall:** **${formatINR(imp.shortfall)}** — prioritize building your Emergency Fund.`
          : `- **Result:** Your liquid reserves cover the 6-month scenario with **${formatINR(imp.projectedReserveAfterStop)}** remaining.`),
      toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Simulate 6 months with ₹0 salary' })),
      calculations: ['6-month burn = (monthly expenses + monthly EMIs) × 6'],
      assumptions: scenario.assumptions,
      missingInformation: [],
    };
  }

  if (intent === 'networth') {
    const forecast = await callTool('forecastNetWorth', { months: 12 });
    return {
      intent,
      answer:
        `### Net Worth & 12-Month Projection (Rules-Based Guidance)\n\n` +
        `- **Current Net Worth:** **${formatINR(forecast.currentNetWorth)}**\n` +
        `- **Conservative (5% p.a.):** ${formatINR(forecast.scenarios.conservative.value)}\n` +
        `- **Moderate (9% p.a.):** ${formatINR(forecast.scenarios.moderate.value)}\n` +
        `- **Optimistic (13% p.a.):** ${formatINR(forecast.scenarios.optimistic.value)}\n\n` +
        (forecast.missingInformation.length
          ? `**Note:** Missing ${forecast.missingInformation.join(' and ')} — projections assume ₹0 monthly surplus until recorded.\n\n`
          : '') +
        `*${forecast.disclaimer}*`,
      toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Compute current net worth and 12-month scenarios' })),
      calculations: ['Monthly compounding across conservative (5%), moderate (9%), and optimistic (13%) scenarios'],
      assumptions: [forecast.scenarios.moderate.assumption],
      missingInformation: forecast.missingInformation,
    };
  }

  // health_score or general_finance
  const health = await callTool('getHealthScore');
  return {
    intent,
    answer:
      `### Financial Health Summary (Rules-Based Guidance)\n\n` +
      `Your Financial Health Score is **${health.score}/100**.\n\n` +
      (health.missingInformation.length
        ? `**Missing Data:** ${health.missingInformation.join('; ')}.\n\n`
        : '') +
      (health.recommendedActions.length
        ? `**Priority Actions:**\n${health.recommendedActions.slice(0, 3).map((a) => `- ${a}`).join('\n')}`
        : ''),
    toolsUsed: toolsCalled.map((t) => ({ name: t.name, reason: 'Retrieve single-source-of-truth Financial Health Score' })),
    calculations: ['Weighted 5-factor Financial Health Score (0-100)'],
    assumptions: [],
    missingInformation: health.missingInformation,
  };
}

module.exports = { generateFallbackResponse };
