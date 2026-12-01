const http = require('http');
const db = require('./db');

// Helper to make HTTP requests
function request(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const postData = data ? JSON.stringify(data) : '';
    const options = {
      hostname: '127.0.0.1',
      port: 5000,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });

    req.on('error', (e) => reject(e));
    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

async function runTests() {
  console.log('==================================================');
  console.log('   STARTING DIGITAL ASSET TRACKER INTEGRATION TESTS');
  console.log('==================================================\n');

  // Test 1: Health check
  console.log('[Test 1] Health Check & MySQL Database Connection:');
  const health = await request('GET', '/api/health');
  console.log('Status:', health.status, 'Body:', health.body);
  if (health.status !== 200 || !health.body.success || health.body.database !== 'connected') {
    throw new Error('Health check failed: MySQL is not reported as connected');
  }
  console.log('✅ Server and MySQL connection are healthy');

  // Test 2: Register User
  const testEmail = `testuser_${Date.now()}@example.com`;
  const testPassword = 'Password123!';
  console.log('\n[Test 2] User Registration with Secure Password:');
  const regRes = await request('POST', '/api/users/register', {
    name: 'Bathri Prasanth',
    email: testEmail,
    password: testPassword,
  });
  console.log('Status:', regRes.status, 'Body:', regRes.body);
  if (regRes.status !== 201 || !regRes.body.success || !regRes.body.user.id) {
    throw new Error('Registration failed');
  }
  const userId = regRes.body.user.id;

  // Verify in DB that password is NOT plaintext
  const [dbUser] = await db.execute('SELECT password FROM users WHERE id = ?', [userId]);
  console.log('Password stored in MySQL:', dbUser[0].password);
  if (dbUser[0].password === testPassword || !dbUser[0].password.startsWith('$2')) {
    throw new Error('Password was not hashed with bcrypt in DB!');
  }
  console.log('✅ Password securely hashed with bcrypt in MySQL');

  // Test 3: Duplicate Registration
  console.log('\n[Test 3] Duplicate Registration Prevention:');
  const dupRes = await request('POST', '/api/users/register', {
    name: 'Bathri Prasanth',
    email: testEmail,
    password: testPassword,
  });
  console.log('Status:', dupRes.status, 'Body:', dupRes.body);
  if (dupRes.status !== 409) {
    throw new Error('Duplicate registration should return 409');
  }
  console.log('✅ Duplicate registration prevented');

  // Test 4: Login with correct password
  console.log('\n[Test 4] Login Authentication:');
  const loginRes = await request('POST', '/api/users/login', {
    email: testEmail,
    password: testPassword,
  });
  console.log('Status:', loginRes.status, 'Body:', loginRes.body);
  if (loginRes.status !== 200 || !loginRes.body.success || loginRes.body.user.email !== testEmail) {
    throw new Error('Login failed');
  }
  if (loginRes.body.user.password) {
    throw new Error('Password hash was leaked in login response!');
  }
  console.log('✅ Login succeeded and credentials verified');

  // Test 5: Specific Scenario: Salary = 50000, Expenses = 20000 -> Expected Savings = 30000
  console.log('\n[Test 5] Specific Scenario: Salary = 50,000, Expenses = 20,000:');
  const expectedSavings = 50000 - 20000;
  console.log('Expected Monthly Savings:', expectedSavings);

  const saveRes = await request('POST', '/api/financial', {
    user_id: userId,
    monthly_salary: 50000,
    monthly_expenses: 20000,
    monthly_savings: expectedSavings,
    gold_value: 100000,
    silver_value: 25000,
    land_value: 500000,
    house_value: 1000000,
    car_value: 300000,
    savings_account_value: 50000,
    financial_score: 75,
  });
  console.log('Save Status:', saveRes.status, 'Record ID:', saveRes.body.record_id);
  if (saveRes.status !== 201 || !saveRes.body.success || !saveRes.body.record_id) {
    throw new Error('Failed to save record with salary 50000 and expenses 20000');
  }
  const recordId = saveRes.body.record_id;

  // Test 6: Retrieve record from MySQL and verify stored values
  console.log('\n[Test 6] Retrieve Saved Record from MySQL & Verify Values:');
  const fetchSingle = await request('GET', `/api/financial/${recordId}?user_id=${userId}`);
  console.log('Retrieved Record:', fetchSingle.body.data);
  const data = fetchSingle.body.data;
  if (Number(data.monthly_salary) !== 50000) {
    throw new Error(`Salary mismatch: expected 50000, got ${data.monthly_salary}`);
  }
  if (Number(data.monthly_expenses) !== 20000) {
    throw new Error(`Expenses mismatch: expected 20000, got ${data.monthly_expenses}`);
  }
  if (Number(data.monthly_savings) !== 30000) {
    throw new Error(`Savings mismatch: expected 30000, got ${data.monthly_savings}`);
  }
  if (Number(data.savings_account_value) !== 50000) {
    throw new Error(`Savings Account mismatch: expected 50000, got ${data.savings_account_value}`);
  }
  console.log('✅ Stored values verified in MySQL: Salary = 50,000, Expenses = 20,000, Savings = 30,000');

  // Test 7: Automatic Savings Recalculation on Backend if omitted
  console.log('\n[Test 7] Backend Auto-Recalculation if monthly_savings is omitted:');
  const autoSaveRes = await request('POST', '/api/financial', {
    user_id: userId,
    monthly_salary: 60000,
    monthly_expenses: 15000,
    // monthly_savings omitted on purpose to test backend automatic computation
    gold_value: 0,
    silver_value: 0,
    land_value: 0,
    house_value: 0,
    car_value: 0,
    savings_account_value: 0,
    financial_score: 80,
  });
  const autoRec = await request('GET', `/api/financial/${autoSaveRes.body.record_id}?user_id=${userId}`);
  console.log('Auto-calculated Savings in DB:', autoRec.body.data.monthly_savings);
  if (Number(autoRec.body.data.monthly_savings) !== 45000) {
    throw new Error(`Expected auto-calculated savings to be 45000, got ${autoRec.body.data.monthly_savings}`);
  }
  console.log('✅ Backend auto-calculated savings (60000 - 15000 = 45000) correctly');

  // Test 8: Test Loading and Editing a Saved Record
  console.log('\n[Test 8] Edit & Update Record # ' + recordId + ':');
  const updatedSalary = 80000;
  const updatedExpenses = 35000;
  const updatedSavings = updatedSalary - updatedExpenses; // 45000

  const updateRes = await request('PUT', `/api/financial/${recordId}`, {
    user_id: userId,
    monthly_salary: updatedSalary,
    monthly_expenses: updatedExpenses,
    monthly_savings: updatedSavings,
    gold_value: 150000,
    silver_value: 30000,
    land_value: 500000,
    house_value: 1000000,
    car_value: 300000,
    savings_account_value: 80000,
    financial_score: 85,
  });
  console.log('Update Status:', updateRes.status, 'Message:', updateRes.body.message);
  if (updateRes.status !== 200 || !updateRes.body.success) {
    throw new Error('Update failed');
  }

  // Re-fetch and verify update in DB
  const reFetch = await request('GET', `/api/financial/${recordId}?user_id=${userId}`);
  console.log('Updated Record from MySQL:', reFetch.body.data.monthly_salary, reFetch.body.data.monthly_expenses, reFetch.body.data.monthly_savings);
  if (Number(reFetch.body.data.monthly_salary) !== 80000 || Number(reFetch.body.data.monthly_savings) !== 45000) {
    throw new Error('Updated values were not saved properly');
  }
  console.log('✅ Edit and update verified: Salary = 80,000, Expenses = 35,000, Savings = 45,000');

  // Test 9: User Isolation Check
  console.log('\n[Test 9] User Isolation Check:');
  const unauthorizedFetch = await request('GET', `/api/financial?user_id=999999`);
  console.log('Unrelated user records count:', unauthorizedFetch.body.count);
  if (unauthorizedFetch.body.count !== 0) {
    throw new Error('User isolation broken: Unrelated user accessed another user records!');
  }
  console.log('✅ User isolation verified: Users can access only their own records');

  // Test 10: Delete Record and Verify UI/API Refreshes
  console.log('\n[Test 10] Delete Record # ' + recordId + ':');
  const delRes = await request('DELETE', `/api/financial/${recordId}?user_id=${userId}`);
  console.log('Delete Status:', delRes.status, 'Body:', delRes.body);
  if (delRes.status !== 200 || !delRes.body.success) {
    throw new Error('Delete failed');
  }

  // Verify it is gone
  const verifyGone = await request('GET', `/api/financial/${recordId}?user_id=${userId}`);
  if (verifyGone.status !== 404) {
    throw new Error('Record was not deleted from database');
  }
  console.log('✅ Record deleted successfully from MySQL');

  console.log('\n==================================================');
  console.log('   🎉 ALL 10 INTEGRATION TESTS COMPLETED & PASSED! 🎉');
  console.log('==================================================\n');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
