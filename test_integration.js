const http = require('http');
const db = require('./db');

function request(method, path, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const postData = data ? JSON.stringify(data) : '';
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const options = {
      hostname: '127.0.0.1',
      port: Number(process.env.PORT) || 5000,
      path,
      method,
      headers,
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log('=== DIGITAL ASSET TRACKER UPGRADED INTEGRATION TESTS ===');

  // 1. Health check
  const health = await request('GET', '/api/health');
  if (health.status !== 200 || !health.body.success) {
    throw new Error('Health check failed');
  }
  console.log('[1/9] Health check passed');

  // 2. Register & JWT
  const emailA = `userA_${Date.now()}@example.com`;
  const emailB = `userB_${Date.now()}@example.com`;
  const regA = await request('POST', '/api/users/register', { name: 'User A', email: emailA, password: 'Password123!' });
  const regB = await request('POST', '/api/users/register', { name: 'User B', email: emailB, password: 'Password123!' });
  if (regA.status !== 201 || !regA.body.token || regB.status !== 201 || !regB.body.token) {
    throw new Error('Registration or JWT issuance failed');
  }
  const tokenA = regA.body.token;
  const tokenB = regB.body.token;
  console.log('[2/9] Registration & JWT issuance passed');

  // 3. Unauthenticated access blocked
  const unauth = await request('GET', '/api/analytics/summary');
  if (unauth.status !== 401) throw new Error('Unauthenticated access was not blocked');
  console.log('[3/9] Auth guard passed (401 on missing token)');

  // 4. Income & Expenses CRUD across 2 months (for prediction testing)
  const inc1 = await request('POST', '/api/income', {
    source_type: 'Monthly Salary',
    amount: 80000,
    entry_date: '2026-10-01',
    description: 'October Salary',
    is_recurring: true,
  }, tokenA);
  const inc2 = await request('POST', '/api/income', {
    source_type: 'Monthly Salary',
    amount: 85000,
    entry_date: '2026-11-01',
    description: 'November Salary',
    is_recurring: true,
  }, tokenA);
  const exp1 = await request('POST', '/api/expenses', {
    category: 'Rent',
    amount: 22000,
    entry_date: '2026-10-05',
    description: 'October Rent',
    payment_method: 'Bank Transfer',
  }, tokenA);
  const exp2 = await request('POST', '/api/expenses', {
    category: 'Food',
    amount: 25000,
    entry_date: '2026-11-05',
    description: 'November Food & Groceries',
    payment_method: 'UPI',
  }, tokenA);
  if (inc1.status !== 201 || inc2.status !== 201 || exp1.status !== 201 || exp2.status !== 201) {
    throw new Error('Income/Expense creation failed');
  }
  console.log('[4/9] Income & Expense CRUD passed');

  // 5. Assets, Savings, Insurance, Loans CRUD
  const assetRes = await request('POST', '/api/assets', {
    asset_class: 'Financial',
    category: 'Mutual Funds',
    name: 'Nifty 50 Index Fund',
    current_value: 250000,
    purchase_value: 200000,
    purchase_date: '2025-01-15',
  }, tokenA);
  const savRes = await request('POST', '/api/savings', {
    category: 'Emergency Fund',
    title: 'Emergency Reserve',
    amount: 150000,
    target_amount: 200000,
    entry_date: '2026-11-10',
  }, tokenA);
  const insRes = await request('POST', '/api/insurance', {
    policy_type: 'Health Insurance',
    provider: 'HDFC ERGO',
    policy_name: 'Optima Secure',
    policy_amount: 1000000,
    premium_amount: 14000,
    premium_frequency: 'Yearly',
    policy_status: 'Active',
  }, tokenA);
  const loanRes = await request('POST', '/api/loans', {
    loan_type: 'Vehicle Loan',
    lender: 'SBI',
    outstanding_balance: 100000,
    monthly_emi: 5000,
    interest_rate: 8.5,
  }, tokenA);
  if ([assetRes, savRes, insRes, loanRes].some((r) => r.status !== 201)) {
    throw new Error('Asset/Savings/Insurance/Loan creation failed');
  }
  console.log('[5/9] Assets, Savings, Insurance & Loans CRUD passed');

  // 6. User Isolation Check (User B cannot access or delete User A's asset)
  const listB = await request('GET', '/api/assets', null, tokenB);
  const delAttemptB = await request('DELETE', `/api/assets/${assetRes.body.data.id}`, null, tokenB);
  if (listB.body.count !== 0 || delAttemptB.status !== 404) {
    throw new Error('User isolation check failed!');
  }
  console.log('[6/9] Strict user isolation passed');

  // 7. Analytics & Predictions verification
  const analytics = await request('GET', '/api/analytics/summary', null, tokenA);
  const s = analytics.body.data.summary;
  if (analytics.status !== 200 || s.netWorth !== 150000 || !analytics.body.data.predictions.expenseForecast.sufficientHistory) {
    throw new Error(`Analytics verification failed: netWorth=${s?.netWorth}`);
  }
  console.log(`[7/9] Analytics & Predictions passed (Score=${s.financialScore}/100, NetWorth=${s.netWorth})`);

  // 8. AI Assistant verification
  const aiRes = await request('POST', '/api/analytics/assistant', {
    question: 'What happens if my expenses increase by 10%?',
  }, tokenA);
  if (aiRes.status !== 200 || !aiRes.body.answer) {
    throw new Error('AI Assistant endpoint failed');
  }
  console.log(`[8/9] AI Assistant passed (mode=${aiRes.body.mode})`);

  // 9. Cleanup test users (CASCADE deletes all test records)
  await db.execute('DELETE FROM users WHERE email IN (?, ?)', [emailA, emailB]);
  console.log('[9/9] Cleanup passed');
  console.log('=== ALL 9 INTEGRATION TESTS PASSED ===');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
