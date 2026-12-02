const db = require('../../db');
const { ALLOWED_TOOL_NAMES } = require('./financialTools');
const { getUserFinancialSnapshot } = require('../../services/financialAnalytics');

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

async function executeTool(toolName, rawArgs = {}, userId) {
  if (!userId || !Number.isInteger(Number(userId))) {
    throw new Error('Verified authenticated user ID is required for tool execution');
  }
  if (!ALLOWED_TOOL_NAMES.has(toolName)) {
    throw new Error(`Unauthorized or unknown tool: ${toolName}`);
  }

  const uid = Number(userId);
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

  switch (toolName) {
    case 'getIncomeSummary': {
      const months = clampInt(args.months, 1, 36, 12);
      const [rows] = await db.execute(
        `SELECT source_type, source_name, amount, entry_date, is_recurring
         FROM income_entries
         WHERE user_id = ? AND entry_date >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)
         ORDER BY entry_date DESC`,
        [uid, months]
      );
      const [legacy] = await db.execute(
        'SELECT monthly_salary, created_at FROM financial_records WHERE user_id = ? ORDER BY created_at DESC LIMIT 6',
        [uid]
      );

      const hasData = rows.length > 0 || legacy.some((r) => Number(r.monthly_salary) > 0);
      const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const bySource = {};
      for (const r of rows) {
        const key = r.source_name ? `${r.source_type} (${r.source_name})` : r.source_type;
        bySource[key] = (bySource[key] || 0) + (Number(r.amount) || 0);
      }

      const monthlyMap = {};
      for (const r of rows) {
        const m = String(r.entry_date).slice(0, 7);
        monthlyMap[m] = (monthlyMap[m] || 0) + (Number(r.amount) || 0);
      }
      const monthlyHistory = Object.entries(monthlyMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, amount]) => ({ month, amount }));
      const latestMonth = monthlyHistory[monthlyHistory.length - 1];
      const monthlyIncome = latestMonth
        ? latestMonth.amount
        : (legacy[0] ? Number(legacy[0].monthly_salary) || 0 : 0);

      return {
        dataAvailable: hasData,
        monthsAnalyzed: months,
        monthlyIncome,
        totalPeriodIncome: total || monthlyIncome,
        sources: Object.entries(bySource).map(([source, amount]) => ({ source, amount })),
        monthlyHistory,
        missingInformation: hasData ? [] : ['No income records found in the database.'],
      };
    }

    case 'getExpensesByCategory': {
      const months = clampInt(args.months, 1, 36, 12);
      const [rows] = await db.execute(
        `SELECT category, amount, entry_date, payment_method
         FROM expense_entries
         WHERE user_id = ? AND entry_date >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)
         ORDER BY entry_date DESC`,
        [uid, months]
      );
      const [legacy] = await db.execute(
        'SELECT monthly_expenses, created_at FROM financial_records WHERE user_id = ? ORDER BY created_at DESC LIMIT 6',
        [uid]
      );

      const hasDetailed = rows.length > 0;
      const hasLegacy = legacy.some((r) => Number(r.monthly_expenses) > 0);
      const hasData = hasDetailed || hasLegacy;

      if (!hasData) {
        return {
          dataAvailable: false,
          totalExpenses: null,
          categories: [],
          monthlyTrends: [],
          message: 'Expenses have not been recorded yet.',
          missingInformation: ['No expense entries found in the database.'],
        };
      }

      const catTotals = {};
      const monthlyMap = {};
      for (const r of rows) {
        catTotals[r.category] = (catTotals[r.category] || 0) + (Number(r.amount) || 0);
        const m = String(r.entry_date).slice(0, 7);
        monthlyMap[m] = (monthlyMap[m] || 0) + (Number(r.amount) || 0);
      }

      return {
        dataAvailable: true,
        monthsAnalyzed: months,
        totalExpenses: hasDetailed ? rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) : Number(legacy[0].monthly_expenses),
        categories: Object.entries(catTotals)
          .map(([category, amount]) => ({ category, amount }))
          .sort((a, b) => b.amount - a.amount),
        monthlyTrends: Object.entries(monthlyMap)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, amount]) => ({ month, amount })),
        note: hasDetailed ? 'Computed from expense_entries' : 'Fallback from legacy financial_records',
        missingInformation: [],
      };
    }

    case 'getAssets': {
      const [rows] = await db.execute(
        `SELECT asset_class, category, name, current_value, purchase_value, purchase_date, last_updated
         FROM assets WHERE user_id = ? ORDER BY current_value DESC`,
        [uid]
      );
      const total = rows.reduce((s, a) => s + (Number(a.current_value) || 0), 0);
      const byCategory = {};
      for (const a of rows) {
        byCategory[a.category] = (byCategory[a.category] || 0) + (Number(a.current_value) || 0);
      }

      return {
        dataAvailable: rows.length > 0,
        totalAssetValue: total,
        physicalTotal: rows.filter((a) => a.asset_class === 'Physical').reduce((s, a) => s + (Number(a.current_value) || 0), 0),
        financialTotal: rows.filter((a) => a.asset_class === 'Financial').reduce((s, a) => s + (Number(a.current_value) || 0), 0),
        categories: Object.entries(byCategory).map(([category, value]) => ({ category, value })),
        items: rows.map((a) => ({
          name: a.name,
          assetClass: a.asset_class,
          category: a.category,
          currentValue: Number(a.current_value) || 0,
          purchaseValue: a.purchase_value !== null ? Number(a.purchase_value) : null,
          purchaseDate: a.purchase_date,
        })),
        missingInformation: rows.length === 0 ? ['No physical or financial assets recorded yet.'] : [],
      };
    }

    case 'getLiabilities': {
      const [rows] = await db.execute(
        `SELECT loan_type, lender, principal_amount, outstanding_balance, monthly_emi, interest_rate, start_date, end_date
         FROM loans WHERE user_id = ? ORDER BY outstanding_balance DESC`,
        [uid]
      );
      return {
        dataAvailable: rows.length > 0,
        totalOutstanding: rows.reduce((s, l) => s + (Number(l.outstanding_balance) || 0), 0),
        totalMonthlyEmi: rows.reduce((s, l) => s + (Number(l.monthly_emi) || 0), 0),
        loans: rows.map((l) => ({
          loanType: l.loan_type,
          lender: l.lender || 'Unspecified',
          principalAmount: Number(l.principal_amount) || 0,
          outstandingBalance: Number(l.outstanding_balance) || 0,
          monthlyEmi: Number(l.monthly_emi) || 0,
          interestRate: l.interest_rate !== null ? Number(l.interest_rate) : null,
          startDate: l.start_date,
          endDate: l.end_date,
        })),
        missingInformation: rows.length === 0 ? ['No loans or liabilities recorded.'] : [],
      };
    }

    case 'getInsurancePolicies': {
      const [rows] = await db.execute(
        `SELECT policy_type, provider, policy_name, policy_amount, premium_amount, premium_frequency, renewal_date, policy_status
         FROM insurance_policies WHERE user_id = ? ORDER BY renewal_date ASC`,
        [uid]
      );
      return {
        dataAvailable: rows.length > 0,
        activePoliciesCount: rows.filter((p) => p.policy_status === 'Active').length,
        totalActiveCover: rows
          .filter((p) => p.policy_status === 'Active')
          .reduce((s, p) => s + (Number(p.policy_amount) || 0), 0),
        policies: rows.map((p) => ({
          policyType: p.policy_type,
          provider: p.provider || 'Unspecified',
          policyName: p.policy_name,
          coverAmount: Number(p.policy_amount) || 0,
          premiumAmount: Number(p.premium_amount) || 0,
          frequency: p.premium_frequency,
          renewalDate: p.renewal_date,
          status: p.policy_status,
        })),
        missingInformation: rows.length === 0 ? ['No insurance policies recorded yet.'] : [],
      };
    }

    case 'getSavings': {
      const [rows] = await db.execute(
        `SELECT category, title, amount, target_amount, entry_date
         FROM savings_entries WHERE user_id = ? ORDER BY entry_date DESC`,
        [uid]
      );
      const emergencyFund = rows
        .filter((s) => s.category === 'Emergency Fund')
        .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
      const bankSavings = rows
        .filter((s) => s.category === 'Bank Savings' || s.category === 'Savings Account Balance')
        .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

      return {
        dataAvailable: rows.length > 0,
        totalRecordedSavings: rows.reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
        emergencyFundTotal: emergencyFund,
        bankSavingsBalance: bankSavings,
        entries: rows.slice(0, 15).map((r) => ({
          category: r.category,
          title: r.title,
          amount: Number(r.amount) || 0,
          targetAmount: Number(r.target_amount) || 0,
          date: r.entry_date,
        })),
        missingInformation: rows.length === 0 ? ['No savings or emergency fund entries recorded yet.'] : [],
      };
    }

    case 'getHealthScore': {
      const snapshot = await getUserFinancialSnapshot(uid);
      return {
        score: snapshot.summary.financialScore,
        savingsRate: snapshot.summary.savingsRate,
        hasIncomeData: snapshot.summary.hasIncomeData,
        hasExpenseData: snapshot.summary.hasExpenseData,
        breakdown: snapshot.healthAnalysis.breakdown,
        positiveFactors: snapshot.healthAnalysis.reasons,
        negativeFactors: snapshot.healthAnalysis.improvements,
        recommendedActions: snapshot.healthAnalysis.actions,
        missingInformation: snapshot.healthAnalysis.missingData || [],
      };
    }

    case 'getUserProfile': {
      const [rows] = await db.execute(
        `SELECT age, dependents, occupation, risk_preference, investment_horizon, financial_goals, monthly_budget_target, emergency_fund_months
         FROM users WHERE id = ?`,
        [uid]
      );
      const u = rows[0] || {};
      const missing = [];
      if (!u.age) missing.push('age');
      if (u.dependents === null || u.dependents === undefined) missing.push('dependents');
      if (!u.financial_goals) missing.push('financial_goals');

      return {
        age: u.age ?? null,
        dependents: u.dependents ?? null,
        occupation: u.occupation || null,
        riskAppetite: u.risk_preference || 'Moderate',
        investmentHorizon: u.investment_horizon || 'Long-term (5+ yrs)',
        financialGoals: u.financial_goals || null,
        monthlyBudgetTarget: Number(u.monthly_budget_target) || 0,
        emergencyFundMonthsTarget: Number(u.emergency_fund_months) || 6,
        missingProfileFields: missing,
      };
    }

    case 'runScenario': {
      const snapshot = await getUserFinancialSnapshot(uid);
      const s = snapshot.summary;
      const salaryStopMonths = clampInt(args.salaryStopMonths, 0, 24, 0);
      const expenseChangePct = clampNum(args.expenseChangePct, -80, 200, 0);
      const emiChangeAmount = clampNum(args.emiChangeAmount, -500000, 500000, 0);
      const extraMonthlyInvestment = clampNum(args.extraMonthlyInvestment, 0, 5000000, 0);

      if (!s.hasExpenseData && (salaryStopMonths > 0 || expenseChangePct !== 0)) {
        return {
          sufficientData: false,
          message: 'Expenses have not been recorded yet. Cannot reliably simulate salary stop or expense changes without monthly expense data.',
          missingInformation: ['Monthly expenses'],
        };
      }

      const baseExpense = s.monthlyExpenses;
      const baseEmi = s.totalMonthlyEmi;
      const simulatedExpense = Math.round(baseExpense * (1 + expenseChangePct / 100));
      const simulatedEmi = Math.max(0, Math.round(baseEmi + emiChangeAmount));
      const totalMonthlyOutflow = simulatedExpense + simulatedEmi;

      const liquidReserve = s.emergencyFundTotal + s.totalSavingsRecorded;
      const runwayMonths = totalMonthlyOutflow > 0 ? Math.round((liquidReserve / totalMonthlyOutflow) * 10) / 10 : null;

      let impactSummary = {};
      if (salaryStopMonths > 0) {
        const totalBurn = totalMonthlyOutflow * salaryStopMonths;
        const remainingReserve = liquidReserve - totalBurn;
        impactSummary = {
          salaryStopMonths,
          monthlyOutflowDuringStop: totalMonthlyOutflow,
          totalReserveRequired: totalBurn,
          currentLiquidReserve: liquidReserve,
          projectedReserveAfterStop: remainingReserve,
          shortfall: remainingReserve < 0 ? Math.abs(remainingReserve) : 0,
          runwayMonths,
        };
      } else {
        const newMonthlySurplus = s.monthlyIncome - simulatedExpense - simulatedEmi - extraMonthlyInvestment;
        impactSummary = {
          baselineMonthlyIncome: s.monthlyIncome,
          baselineMonthlyExpenses: baseExpense,
          simulatedMonthlyExpenses: simulatedExpense,
          simulatedMonthlyEmi: simulatedEmi,
          extraMonthlyInvestment,
          newMonthlySurplus: s.hasIncomeData ? newMonthlySurplus : null,
          annualSavingsImpact: s.hasIncomeData ? (newMonthlySurplus - (s.monthlyIncome - baseExpense - baseEmi)) * 12 : null,
        };
      }

      return {
        sufficientData: true,
        assumptions: [
          'Uses your latest recorded monthly income, expenses, savings, and EMIs from MySQL.',
          'Assumes liquid reserves equal recorded Emergency Fund + Savings entries.',
        ],
        impactSummary,
      };
    }

    case 'forecastNetWorth': {
      const months = clampInt(args.months, 3, 120, 12);
      const snapshot = await getUserFinancialSnapshot(uid);
      const s = snapshot.summary;
      const hasSufficient = s.hasIncomeData && s.hasExpenseData;

      const monthlySurplus = hasSufficient ? Math.max(0, s.monthlyIncome - s.monthlyExpenses) : 0;
      const project = (annualRate, savingsFactor) => {
        const r = annualRate / 12;
        let nw = s.netWorth;
        const contrib = monthlySurplus * savingsFactor;
        for (let i = 0; i < months; i++) {
          nw = nw * (1 + r) + contrib;
        }
        return Math.round(nw);
      };

      return {
        dataSufficiency: hasSufficient ? 'sufficient' : 'partial',
        missingInformation: [
          ...(!s.hasIncomeData ? ['Monthly income'] : []),
          ...(!s.hasExpenseData ? ['Monthly expenses'] : []),
        ],
        currentNetWorth: s.netWorth,
        forecastMonths: months,
        scenarios: {
          conservative: { value: project(0.05, 0.8), assumption: '5% p.a. growth, 80% of monthly surplus invested' },
          moderate: { value: project(0.09, 1.0), assumption: '9% p.a. growth, 100% of monthly surplus invested' },
          optimistic: { value: project(0.13, 1.15), assumption: '13% p.a. growth, 115% of monthly surplus invested' },
        },
        disclaimer: 'Projections are mathematical estimates based on stated assumptions, not guaranteed returns.',
      };
    }

    default:
      throw new Error(`Unhandled tool: ${toolName}`);
  }
}

module.exports = { executeTool };
