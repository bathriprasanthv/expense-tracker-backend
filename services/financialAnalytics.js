const db = require('../db');

function formatINR(num) {
  const n = Math.round(Number(num) || 0);
  const abs = Math.abs(n).toLocaleString('en-IN');
  return n < 0 ? `-₹${abs}` : `₹${abs}`;
}

function monthKey(dateVal) {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return String(dateVal).slice(0, 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function linearRegressionNext(values) {
  const n = values.length;
  if (n === 0) return 0;
  if (n === 1) return values[0];
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return sumY / n;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return Math.max(0, intercept + slope * n);
}

/**
 * Compute transparent Financial Health Score (0-100) with full breakdown.
 */
function computeFinancialHealthScore({
  hasIncomeData,
  hasExpenseData,
  monthlyIncome,
  monthlyExpenses,
  monthlySavings,
  emergencyFundTotal,
  emergencyFundMonthsTarget,
  totalAssets,
  financialAssetsTotal,
  totalLiabilities,
  totalMonthlyEmi,
  hasHealthInsurance,
  hasTermInsurance,
  assetCategoriesCount,
}) {
  const breakdown = [];
  const reasons = [];
  const improvements = [];
  const actions = [];
  const missingData = [];

  // 1. Savings Rate (max 25)
  const canComputeSavingsRate = hasIncomeData && hasExpenseData && monthlyIncome > 0;
  const savingsRate = canComputeSavingsRate ? (monthlySavings / monthlyIncome) * 100 : null;
  let savingsPts = 0;
  if (canComputeSavingsRate) {
    if (savingsRate >= 30) savingsPts = 25;
    else if (savingsRate >= 20) savingsPts = 20;
    else if (savingsRate >= 10) savingsPts = 12;
    else if (savingsRate > 0) savingsPts = 6;
  } else {
    missingData.push(!hasExpenseData ? 'Expenses have not been recorded yet' : 'Income has not been recorded yet');
  }
  breakdown.push({
    factor: 'Savings Rate',
    score: savingsPts,
    max: 25,
    status: canComputeSavingsRate ? 'ok' : 'not_enough_data',
    metric: canComputeSavingsRate ? `${Math.round(savingsRate)}% of income` : 'Not enough data (add income & expenses)',
  });
  if (!canComputeSavingsRate) {
    improvements.push('Savings Rate');
    actions.push('Expenses have not been recorded yet. Add your monthly expenses to calculate your real savings rate.');
  } else if (savingsPts >= 20) {
    reasons.push(`Strong monthly savings rate of ${Math.round(savingsRate)}%.`);
  } else {
    improvements.push('Savings Rate');
    actions.push('Aim to save at least 20% of your monthly income by trimming discretionary expenses.');
  }

  // 2. Emergency Fund Adequacy (max 20)
  const targetMonths = Math.max(1, Number(emergencyFundMonthsTarget) || 6);
  const monthlyOutflow = (hasExpenseData ? Math.max(monthlyExpenses, 0) : 0) + Math.max(totalMonthlyEmi, 0);
  const hasOutflowBaseline = monthlyOutflow > 0;
  const targetEmergency = hasOutflowBaseline ? monthlyOutflow * targetMonths : 0;
  const emergencyRatio = targetEmergency > 0 ? emergencyFundTotal / targetEmergency : 0;
  let emergencyPts = 0;
  if (!hasOutflowBaseline) {
    emergencyPts = 0;
    missingData.push('Expense baseline needed for emergency fund target');
  } else if (emergencyRatio >= 1) emergencyPts = 20;
  else if (emergencyRatio >= 0.75) emergencyPts = 15;
  else if (emergencyRatio >= 0.5) emergencyPts = 10;
  else if (emergencyRatio >= 0.25) emergencyPts = 5;

  breakdown.push({
    factor: 'Emergency Fund',
    score: emergencyPts,
    max: 20,
    status: hasOutflowBaseline ? 'ok' : 'not_enough_data',
    metric: hasOutflowBaseline ? `${Math.round(Math.min(emergencyRatio, 1) * 100)}% of ${targetMonths}-mo target` : 'Not enough data (add expenses)',
  });
  if (!hasOutflowBaseline) {
    improvements.push('Emergency Fund');
    actions.push('Record your monthly expenses to calculate an accurate emergency fund target.');
  } else if (emergencyPts >= 15) {
    reasons.push(`Emergency fund covers ${Math.round(emergencyRatio * targetMonths)} months of essential expenses.`);
  } else {
    improvements.push('Emergency Fund');
    actions.push(`Build an emergency reserve of ${formatINR(targetEmergency)} (${targetMonths} months of expenses & EMIs).`);
  }

  // 3. Debt & EMI Burden (max 20)
  const emiRatio = monthlyIncome > 0 ? (totalMonthlyEmi / monthlyIncome) * 100 : (totalMonthlyEmi > 0 ? 100 : 0);
  let debtPts = 20;
  if (totalLiabilities > 0 || totalMonthlyEmi > 0) {
    if (emiRatio <= 15) debtPts = 18;
    else if (emiRatio <= 30) debtPts = 12;
    else if (emiRatio <= 45) debtPts = 6;
    else debtPts = 2;
  }
  breakdown.push({
    factor: 'Debt Management',
    score: debtPts,
    max: 20,
    metric: totalLiabilities === 0 ? 'Debt-free' : `${Math.round(emiRatio)}% EMI-to-income`,
  });
  if (debtPts >= 18) {
    reasons.push(totalLiabilities === 0 ? 'Zero outstanding debt.' : `Manageable EMI burden at ${Math.round(emiRatio)}% of income.`);
  } else {
    improvements.push('Debt Burden');
    actions.push('Prioritize paying down high-interest loans or credit card dues to keep EMIs under 30% of income.');
  }

  // 4. Insurance Protection (max 15)
  let insPts = 0;
  if (hasHealthInsurance) insPts += 8;
  if (hasTermInsurance) insPts += 7;
  breakdown.push({
    factor: 'Insurance Coverage',
    score: insPts,
    max: 15,
    metric: `${hasHealthInsurance ? 'Health' : 'No Health'} / ${hasTermInsurance ? 'Term' : 'No Term'}`,
  });
  if (insPts === 15) {
    reasons.push('Both health and term/life insurance policies are active.');
  } else {
    improvements.push('Insurance Coverage');
    if (!hasHealthInsurance) actions.push('Add an active Health Insurance policy to protect savings from medical emergencies.');
    if (!hasTermInsurance) actions.push('Consider Term Life Insurance if you have financial dependents.');
  }

  // 5. Asset & Investment Diversification (max 20)
  let assetPts = Math.min(assetCategoriesCount * 3, 12);
  const netWorth = totalAssets - totalLiabilities;
  if (netWorth > 0 && financialAssetsTotal > 0) assetPts += 8;
  else if (netWorth > 0) assetPts += 4;

  breakdown.push({
    factor: 'Asset Diversification',
    score: assetPts,
    max: 20,
    metric: `${assetCategoriesCount} asset categories`,
  });
  if (assetPts >= 14) {
    reasons.push(`Well-diversified across ${assetCategoriesCount} asset categories.`);
  } else {
    improvements.push('Asset Diversification');
    actions.push('Diversify across both liquid financial assets (mutual funds, deposits) and long-term assets.');
  }

  const totalScore = Math.max(0, Math.min(100, Math.round(savingsPts + emergencyPts + debtPts + insPts + assetPts)));

  return {
    score: totalScore,
    savingsRate: savingsRate !== null ? Math.round(savingsRate * 10) / 10 : null,
    breakdown,
    reasons,
    improvements,
    actions,
    missingData,
  };
}

/**
 * Fetch and aggregate all financial data for a user, optionally filtered by date range.
 */
async function getUserFinancialSnapshot(userId, { startDate, endDate } = {}) {
  const [userRows] = await db.execute(
    'SELECT id, name, email, risk_preference, investment_horizon, monthly_budget_target, emergency_fund_months FROM users WHERE id = ?',
    [userId]
  );
  const user = userRows[0] || {};

  const dateFilter = (col) => {
    const clauses = ['user_id = ?'];
    const params = [userId];
    if (startDate) {
      clauses.push(`${col} >= ?`);
      params.push(startDate);
    }
    if (endDate) {
      clauses.push(`${col} <= ?`);
      params.push(endDate);
    }
    return { where: clauses.join(' AND '), params };
  };

  const incF = dateFilter('entry_date');
  const expF = dateFilter('entry_date');
  const savF = dateFilter('entry_date');

  const [
    [incomeRows],
    [expenseRows],
    [savingsRows],
    [assetRows],
    [insuranceRows],
    [loanRows],
    [legacyRows],
    [scoreHistoryRows],
  ] = await Promise.all([
    db.execute(`SELECT * FROM income_entries WHERE ${incF.where} ORDER BY entry_date ASC`, incF.params),
    db.execute(`SELECT * FROM expense_entries WHERE ${expF.where} ORDER BY entry_date ASC`, expF.params),
    db.execute(`SELECT * FROM savings_entries WHERE ${savF.where} ORDER BY entry_date ASC`, savF.params),
    db.execute('SELECT * FROM assets WHERE user_id = ? ORDER BY current_value DESC', [userId]),
    db.execute('SELECT * FROM insurance_policies WHERE user_id = ? ORDER BY renewal_date ASC', [userId]),
    db.execute('SELECT * FROM loans WHERE user_id = ? ORDER BY outstanding_balance DESC', [userId]),
    db.execute('SELECT * FROM financial_records WHERE user_id = ? ORDER BY created_at ASC', [userId]),
    db.execute('SELECT * FROM financial_score_history WHERE user_id = ? ORDER BY recorded_at ASC', [userId]),
  ]);

  // Monthly aggregation across income_entries & expense_entries
  const monthlyMap = {};
  const ensureMonth = (m) => {
    if (!monthlyMap[m]) monthlyMap[m] = { month: m, income: 0, expenses: 0, recordedSavings: 0 };
  };

  for (const r of incomeRows) {
    const m = monthKey(r.entry_date);
    if (!m) continue;
    ensureMonth(m);
    monthlyMap[m].income += Number(r.amount) || 0;
  }
  for (const r of expenseRows) {
    const m = monthKey(r.entry_date);
    if (!m) continue;
    ensureMonth(m);
    monthlyMap[m].expenses += Number(r.amount) || 0;
  }
  for (const r of savingsRows) {
    const m = monthKey(r.entry_date);
    if (!m) continue;
    ensureMonth(m);
    monthlyMap[m].recordedSavings += Number(r.amount) || 0;
  }

  // Fallback to legacy financial_records if detailed entries are empty
  if (incomeRows.length === 0 && expenseRows.length === 0 && legacyRows.length > 0) {
    for (const r of legacyRows) {
      const m = monthKey(r.created_at);
      if (!m) continue;
      ensureMonth(m);
      monthlyMap[m].income = Math.max(monthlyMap[m].income, Number(r.monthly_salary) || 0);
      monthlyMap[m].expenses = Math.max(monthlyMap[m].expenses, Number(r.monthly_expenses) || 0);
      monthlyMap[m].recordedSavings = Math.max(monthlyMap[m].recordedSavings, Number(r.monthly_savings) || 0);
    }
  }

  const monthlySeries = Object.values(monthlyMap)
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      netSavings: m.income - m.expenses,
    }));

  // Current month or latest active month metrics
  const nowMonth = monthKey(new Date());
  const currentMonthData =
    monthlyMap[nowMonth] ||
    monthlySeries[monthlySeries.length - 1] || { income: 0, expenses: 0, recordedSavings: 0 };

  const hasIncomeData = incomeRows.length > 0 || legacyRows.some((r) => Number(r.monthly_salary) > 0);
  const hasExpenseData = expenseRows.length > 0 || legacyRows.some((r) => Number(r.monthly_expenses) > 0);

  const monthlyIncome = currentMonthData.income;
  const monthlyExpenses = currentMonthData.expenses;
  const monthlySavings = hasExpenseData ? monthlyIncome - monthlyExpenses : null;

  const totalIncome = incomeRows.length > 0
    ? incomeRows.reduce((s, r) => s + (Number(r.amount) || 0), 0)
    : monthlySeries.reduce((s, m) => s + m.income, 0);
  const totalExpenses = expenseRows.length > 0
    ? expenseRows.reduce((s, r) => s + (Number(r.amount) || 0), 0)
    : monthlySeries.reduce((s, m) => s + m.expenses, 0);

  // Expense by category
  const expenseByCategoryMap = {};
  for (const r of expenseRows) {
    expenseByCategoryMap[r.category] = (expenseByCategoryMap[r.category] || 0) + (Number(r.amount) || 0);
  }
  const expenseByCategory = Object.entries(expenseByCategoryMap)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  // Assets totals (include legacy financial_records latest assets ONLY if assets table is empty)
  let totalAssets = assetRows.reduce((s, a) => s + (Number(a.current_value) || 0), 0);
  let effectiveAssets = assetRows;
  if (assetRows.length === 0 && legacyRows.length > 0) {
    const latest = legacyRows[legacyRows.length - 1];
    const legacyPairs = [
      { asset_class: 'Physical', category: 'Gold', name: 'Gold Holdings', current_value: Number(latest.gold_value) || 0 },
      { asset_class: 'Physical', category: 'Silver', name: 'Silver Holdings', current_value: Number(latest.silver_value) || 0 },
      { asset_class: 'Physical', category: 'Land', name: 'Land', current_value: Number(latest.land_value) || 0 },
      { asset_class: 'Physical', category: 'House/Property', name: 'House/Property', current_value: Number(latest.house_value) || 0 },
      { asset_class: 'Physical', category: 'Vehicles', name: 'Vehicle', current_value: Number(latest.car_value) || 0 },
      { asset_class: 'Financial', category: 'Bank Deposits', name: 'Savings Account', current_value: Number(latest.savings_account_value) || 0 },
    ].filter((a) => a.current_value > 0);
    effectiveAssets = legacyPairs;
    totalAssets = legacyPairs.reduce((s, a) => s + a.current_value, 0);
  }

  // Add Savings Account Balance / Emergency Fund from savings_entries if not duplicated
  const emergencyFundTotal = savingsRows
    .filter((s) => s.category === 'Emergency Fund')
    .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const totalSavingsRecorded = savingsRows.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

  const financialAssetsTotal = effectiveAssets
    .filter((a) => a.asset_class === 'Financial')
    .reduce((s, a) => s + (Number(a.current_value) || 0), 0);
  const physicalAssetsTotal = effectiveAssets
    .filter((a) => a.asset_class === 'Physical')
    .reduce((s, a) => s + (Number(a.current_value) || 0), 0);

  const assetDistributionMap = {};
  for (const a of effectiveAssets) {
    assetDistributionMap[a.category] = (assetDistributionMap[a.category] || 0) + (Number(a.current_value) || 0);
  }
  const assetDistribution = Object.entries(assetDistributionMap)
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value);

  const investmentAllocation = effectiveAssets
    .filter((a) => a.asset_class === 'Financial')
    .reduce((acc, a) => {
      const existing = acc.find((x) => x.category === a.category);
      if (existing) existing.value += Number(a.current_value) || 0;
      else acc.push({ category: a.category, value: Number(a.current_value) || 0 });
      return acc;
    }, [])
    .sort((a, b) => b.value - a.value);

  // Liabilities & Loans
  const totalLiabilities = loanRows.reduce((s, l) => s + (Number(l.outstanding_balance) || 0), 0);
  const totalMonthlyEmi = loanRows.reduce((s, l) => s + (Number(l.monthly_emi) || 0), 0);
  const liabilityDistributionMap = {};
  for (const l of loanRows) {
    liabilityDistributionMap[l.loan_type] =
      (liabilityDistributionMap[l.loan_type] || 0) + (Number(l.outstanding_balance) || 0);
  }
  const liabilityDistribution = Object.entries(liabilityDistributionMap)
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value);

  const netWorth = totalAssets - totalLiabilities;

  // Insurance
  const activePolicies = insuranceRows.filter((p) => p.policy_status === 'Active');
  const totalInsuranceCover = activePolicies.reduce((s, p) => s + (Number(p.policy_amount) || 0), 0);
  const hasHealthInsurance = activePolicies.some((p) => p.policy_type === 'Health Insurance');
  const hasTermInsurance = activePolicies.some(
    (p) => p.policy_type === 'Term Insurance' || p.policy_type === 'Life Insurance'
  );

  // Health score
  const health = computeFinancialHealthScore({
    hasIncomeData,
    hasExpenseData,
    monthlyIncome,
    monthlyExpenses,
    monthlySavings: monthlySavings ?? 0,
    emergencyFundTotal: emergencyFundTotal + (effectiveAssets.find((a) => a.category === 'Bank Deposits')?.current_value || 0),
    emergencyFundMonthsTarget: user.emergency_fund_months || 6,
    totalAssets,
    financialAssetsTotal,
    totalLiabilities,
    totalMonthlyEmi,
    hasHealthInsurance,
    hasTermInsurance,
    assetCategoriesCount: Object.keys(assetDistributionMap).length,
  });

  // Record score snapshot if score changed or no snapshot today
  const latestHistory = scoreHistoryRows[scoreHistoryRows.length - 1];
  const previousScore = scoreHistoryRows.length >= 2 ? scoreHistoryRows[scoreHistoryRows.length - 2].score : (latestHistory?.score ?? null);
  const todayStr = new Date().toISOString().slice(0, 10);
  const latestDateStr = latestHistory?.recorded_at ? new Date(latestHistory.recorded_at).toISOString().slice(0, 10) : null;

  if (
    (monthlyIncome > 0 || totalAssets > 0 || totalLiabilities > 0) &&
    (!latestHistory || latestDateStr !== todayStr || Number(latestHistory.score) !== health.score || Number(latestHistory.net_worth) !== netWorth)
  ) {
    await db.execute(
      `INSERT INTO financial_score_history (user_id, score, savings_rate, total_assets, total_liabilities, net_worth)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, health.score, health.savingsRate, totalAssets, totalLiabilities, netWorth]
    );
  }

  // Predictions
  const expenseMonthlyValues = monthlySeries.map((m) => m.expenses).filter((v) => v > 0);
  const incomeMonthlyValues = monthlySeries.map((m) => m.income).filter((v) => v > 0);
  const hasEnoughExpenseHistory = expenseMonthlyValues.length >= 2;
  const avgMonthlyExpense =
    expenseMonthlyValues.length > 0
      ? expenseMonthlyValues.reduce((a, b) => a + b, 0) / expenseMonthlyValues.length
      : 0;
  const avgMonthlyIncome =
    incomeMonthlyValues.length > 0
      ? incomeMonthlyValues.reduce((a, b) => a + b, 0) / incomeMonthlyValues.length
      : monthlyIncome;

  const predictedNextExpense = hasEnoughExpenseHistory
    ? Math.round(linearRegressionNext(expenseMonthlyValues))
    : null;

  const expenseGrowthPct =
    hasEnoughExpenseHistory && avgMonthlyExpense > 0
      ? Math.round(((predictedNextExpense - avgMonthlyExpense) / avgMonthlyExpense) * 1000) / 10
      : null;

  // Detect unusual spending spikes in latest month vs average per category
  const unusualPatterns = [];
  if (expenseRows.length >= 4 && monthlySeries.length >= 2) {
    const latestMonth = monthlySeries[monthlySeries.length - 1].month;
    const catTotals = {};
    const catMonths = {};
    const latestCatTotals = {};
    for (const r of expenseRows) {
      const m = monthKey(r.entry_date);
      catTotals[r.category] = (catTotals[r.category] || 0) + Number(r.amount);
      if (!catMonths[r.category]) catMonths[r.category] = new Set();
      catMonths[r.category].add(m);
      if (m === latestMonth) {
        latestCatTotals[r.category] = (latestCatTotals[r.category] || 0) + Number(r.amount);
      }
    }
    for (const [cat, latestAmt] of Object.entries(latestCatTotals)) {
      const monthsCount = catMonths[cat]?.size || 1;
      const avgCat = catTotals[cat] / monthsCount;
      if (monthsCount >= 2 && latestAmt > avgCat * 1.35) {
        unusualPatterns.push({
          category: cat,
          latestAmount: Math.round(latestAmt),
          averageAmount: Math.round(avgCat),
          increasePct: Math.round(((latestAmt - avgCat) / avgCat) * 100),
        });
      }
    }
  }

  // Category-wise expected expenses for next month
  const categoryMonthlySeries = {};
  for (const r of expenseRows) {
    const m = monthKey(r.entry_date);
    if (!m) continue;
    if (!categoryMonthlySeries[r.category]) categoryMonthlySeries[r.category] = {};
    categoryMonthlySeries[r.category][m] = (categoryMonthlySeries[r.category][m] || 0) + (Number(r.amount) || 0);
  }
  const orderedMonths = monthlySeries.map((m) => m.month);
  const categoryForecasts = hasEnoughExpenseHistory
    ? Object.entries(categoryMonthlySeries)
        .map(([category, mMap]) => {
          const vals = orderedMonths.map((m) => mMap[m] || 0);
          const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
          const predicted = Math.round(linearRegressionNext(vals));
          return {
            category,
            averageMonthly: Math.round(avg),
            predictedNextMonth: predicted,
          };
        })
        .sort((a, b) => b.predictedNextMonth - a.predictedNextMonth)
    : [];

  // Savings prediction
  const avgMonthlyNetSavings = avgMonthlyIncome - avgMonthlyExpense;
  const hasEnoughSavingsHistory = monthlySeries.length >= 2 && (avgMonthlyIncome > 0 || avgMonthlyExpense > 0);
  const expectedMonthlySavings = Math.round(
    hasEnoughSavingsHistory ? avgMonthlyNetSavings : monthlySavings
  );

  // Net worth projections (Conservative 5% p.a., Moderate 9% p.a., Optimistic 13% p.a.)
  const projectNetWorth = (months, annualRate, savingsFactor) => {
    const monthlyRate = annualRate / 12;
    let nw = netWorth;
    const monthlyContrib = Math.max(0, expectedMonthlySavings) * savingsFactor;
    for (let i = 0; i < months; i++) {
      nw = nw * (1 + monthlyRate) + monthlyContrib;
    }
    return Math.round(nw);
  };

  const netWorthProjections = {
    horizons: [6, 12, 24, 36],
    conservative: [6, 12, 24, 36].map((m) => ({
      months: m,
      value: projectNetWorth(m, 0.05, 0.8),
    })),
    moderate: [6, 12, 24, 36].map((m) => ({
      months: m,
      value: projectNetWorth(m, 0.09, 1.0),
    })),
    optimistic: [6, 12, 24, 36].map((m) => ({
      months: m,
      value: projectNetWorth(m, 0.13, 1.15),
    })),
    assumptions: {
      conservative: '5% annual asset growth, 80% of average monthly savings retained',
      moderate: '9% annual asset growth, 100% of average monthly savings retained',
      optimistic: '13% annual asset growth, 115% of average monthly savings retained',
    },
  };

  return {
    user,
    summary: {
      hasIncomeData,
      hasExpenseData,
      totalIncome,
      totalExpenses,
      monthlyIncome,
      monthlyExpenses,
      monthlySavings: monthlySavings ?? 0,
      savingsRate: health.savingsRate,
      totalAssets,
      physicalAssetsTotal,
      financialAssetsTotal,
      totalLiabilities,
      totalMonthlyEmi,
      netWorth,
      emergencyFundTotal,
      totalSavingsRecorded,
      totalInsuranceCover,
      activePoliciesCount: activePolicies.length,
      hasHealthInsurance,
      hasTermInsurance,
      financialScore: health.score,
      previousScore,
      scoreDelta: previousScore !== null ? health.score - previousScore : 0,
    },
    healthAnalysis: health,
    charts: {
      monthlySeries,
      expenseByCategory,
      assetDistribution,
      liabilityDistribution,
      investmentAllocation,
      scoreHistory: scoreHistoryRows.map((h) => ({
        date: h.recorded_at,
        score: Number(h.score),
        netWorth: Number(h.net_worth),
        totalAssets: Number(h.total_assets),
        totalLiabilities: Number(h.total_liabilities),
      })),
    },
    predictions: {
      expenseForecast: {
        sufficientHistory: hasEnoughExpenseHistory,
        monthsAnalyzed: expenseMonthlyValues.length,
        currentAverage: Math.round(avgMonthlyExpense),
        predictedNextMonth: predictedNextExpense,
        growthPct: expenseGrowthPct,
        highestCategories: expenseByCategory.slice(0, 4),
        categoryForecasts,
        unusualPatterns,
        method: 'Linear trend regression over monthly expense totals',
      },
      savingsForecast: {
        sufficientHistory: hasEnoughSavingsHistory,
        monthsAnalyzed: monthlySeries.length,
        expectedMonthlySavings,
        projected3Months: expectedMonthlySavings * 3,
        projected6Months: expectedMonthlySavings * 6,
        projected12Months: expectedMonthlySavings * 12,
        actualTotalRecorded: totalSavingsRecorded,
        method: 'Average monthly income minus average monthly expenses',
      },
      netWorthProjections,
    },
    rawCounts: {
      income: incomeRows.length,
      expenses: expenseRows.length,
      savings: savingsRows.length,
      assets: effectiveAssets.length,
      insurance: insuranceRows.length,
      loans: loanRows.length,
    },
  };
}

/**
 * Rule-based analytical responder when external AI API key is not configured.
 * Computes exact numbers from the user's real DB snapshot.
 */
function buildDeterministicInsight(question, snapshot) {
  const q = String(question || '').toLowerCase();
  const s = snapshot.summary;
  const topCat = snapshot.charts.expenseByCategory[0];
  const efTarget = (s.monthlyExpenses + s.totalMonthlyEmi) * (snapshot.user.emergency_fund_months || 6);

  if (q.includes('10%') || q.includes('increase')) {
    const newExp = Math.round(s.monthlyExpenses * 1.1);
    const newSav = s.monthlyIncome - newExp;
    const diff = s.monthlySavings - newSav;
    return (
      `If your monthly expenses (${formatINR(s.monthlyExpenses)}) increase by 10% to ${formatINR(newExp)}, ` +
      `your monthly savings will drop by ${formatINR(diff)} to ${formatINR(newSav)}/month. ` +
      `Over 12 months, that reduces your cumulative savings by ${formatINR(diff * 12)}.`
    );
  }

  if (q.includes('category') || q.includes('consumes most') || q.includes('highest')) {
    if (!topCat) {
      return 'You have not recorded categorized expenses yet. Add entries in Income & Expenses to see category-level breakdowns.';
    }
    const pct = s.monthlyIncome > 0 ? Math.round((topCat.amount / s.monthlyIncome) * 100) : 0;
    return (
      `Your highest spending category is ${topCat.category} at ${formatINR(topCat.amount)}` +
      (pct > 0 ? ` (${pct}% of your monthly income).` : '.') +
      (snapshot.charts.expenseByCategory[1]
        ? ` The second largest is ${snapshot.charts.expenseByCategory[1].category} (${formatINR(snapshot.charts.expenseByCategory[1].amount)}).`
        : '')
    );
  }

  if (q.includes('reduce') || q.includes('cut')) {
    const tips = [];
    if (topCat) {
      tips.push(`Review ${topCat.category} (${formatINR(topCat.amount)}), your largest expense category — a 15% trim saves ${formatINR(topCat.amount * 0.15)}.`);
    }
    if (s.totalMonthlyEmi > 0) {
      tips.push(`Your monthly EMIs total ${formatINR(s.totalMonthlyEmi)}; refinancing or prepaying high-interest debt reduces outflow.`);
    }
    if (tips.length === 0) {
      tips.push('Log your expenses with categories and payment methods in Income & Expenses so we can pinpoint reduction opportunities.');
    }
    return tips.join(' ');
  }

  if (q.includes('saving enough') || q.includes('savings')) {
    return (
      `Your current monthly income is ${formatINR(s.monthlyIncome)} and expenses are ${formatINR(s.monthlyExpenses)}, ` +
      `giving a savings rate of ${s.savingsRate}% (${formatINR(s.monthlySavings)}/month). ` +
      (s.savingsRate >= 20
        ? 'You meet or exceed the 20% benchmark. Consider channeling surplus into diversified financial assets.'
        : 'The recommended benchmark is at least 20% of monthly income. Increasing savings will also raise your Financial Health Score.')
    );
  }

  if (q.includes('emergency')) {
    const gap = Math.max(0, efTarget - s.emergencyFundTotal);
    return (
      `Based on ${snapshot.user.emergency_fund_months || 6} months of essential expenses and EMIs, your target emergency fund is ${formatINR(efTarget)}. ` +
      `You currently have ${formatINR(s.emergencyFundTotal)} earmarked in Emergency Fund savings. ` +
      (gap > 0
        ? `You need ${formatINR(gap)} more to reach full coverage.`
        : 'Your emergency fund target is fully covered.')
    );
  }

  if (q.includes('net worth')) {
    return (
      `Your current Net Worth is ${formatINR(s.netWorth)} (Assets: ${formatINR(s.totalAssets)} minus Liabilities: ${formatINR(s.totalLiabilities)}). ` +
      `To improve it: maintain a positive monthly savings surplus (${formatINR(s.monthlySavings)}/month), steadily pay down ${formatINR(s.totalLiabilities)} in liabilities, and allocate savings into compounding assets.`
    );
  }

  if (q.includes('health') || q.includes('score')) {
    return (
      `Your Financial Health Score is ${s.financialScore}/100. ` +
      (snapshot.healthAnalysis.reasons.length ? `Strengths: ${snapshot.healthAnalysis.reasons.join(' ')} ` : '') +
      (snapshot.healthAnalysis.actions.length ? `Next steps: ${snapshot.healthAnalysis.actions.slice(0, 2).join(' ')}` : '')
    );
  }

  if (q.includes('six months') || q.includes('6 months') || q.includes('focus')) {
    const priorities = snapshot.healthAnalysis.actions.length
      ? snapshot.healthAnalysis.actions.slice(0, 3).map((a, i) => `${i + 1}. ${a}`).join(' ')
      : '1. Continue tracking income and expenses consistently. 2. Maintain your emergency reserve. 3. Diversify across financial assets.';
    return `Over the next 6 months, focus on: ${priorities}`;
  }

  return (
    `Summary from your records — Income: ${formatINR(s.monthlyIncome)}, Expenses: ${formatINR(s.monthlyExpenses)}, ` +
    `Savings Rate: ${s.savingsRate}%, Net Worth: ${formatINR(s.netWorth)}, Health Score: ${s.financialScore}/100. ` +
    (snapshot.healthAnalysis.actions[0] || 'Keep logging your transactions regularly for sharper forecasts.')
  );
}

module.exports = {
  getUserFinancialSnapshot,
  computeFinancialHealthScore,
  buildDeterministicInsight,
  formatINR,
};
