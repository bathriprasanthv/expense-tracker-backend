const assert = require('assert');
const http = require('http');
const db = require('./db');
const { askCopilot, DISCONNECTED_BANNER } = require('./ai/services/aiService');
const { executeTool } = require('./ai/tools/toolExecutor');

function request(method, path, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const postData = data ? JSON.stringify(data) : '';
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: Number(process.env.PORT) || 5000,
        path,
        method,
        headers,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(body), raw: body });
          } catch {
            resolve({ status: res.statusCode, headers: res.headers, raw: body });
          }
        });
      }
    );
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runAiTests() {
  console.log('=== AI COPILOT AUTOMATED TESTS ===');
  await db.initDatabase();

  const emailA = `ai_userA_${Date.now()}@example.com`;
  const emailB = `ai_userB_${Date.now()}@example.com`;
  const regA = await request('POST', '/api/users/register', { name: 'AI User A', email: emailA, password: 'Password123!' });
  const regB = await request('POST', '/api/users/register', { name: 'AI User B', email: emailB, password: 'Password123!' });
  assert.strictEqual(regA.status, 201);
  assert.strictEqual(regB.status, 201);

  const userAId = regA.body.user.id;
  const tokenA = regA.body.token;
  const tokenB = regB.body.token;

  // Insert ONLY income for User A (NO expenses!) to test missing-expenses honesty
  await request('POST', '/api/income', {
    source_type: 'Monthly Salary',
    source_name: 'Tech Corp',
    amount: 90000,
    entry_date: '2026-11-01',
    is_recurring: true,
  }, tokenA);

  // Ensure AI_API_KEY is unset for disconnected tests
  const prevKey = process.env.AI_API_KEY;
  delete process.env.AI_API_KEY;

  // 1. Test missing expenses is NEVER treated as ₹0 confirmed expenses or 100% savings rate
  const expCheck = await executeTool('getExpensesByCategory', {}, userAId);
  assert.strictEqual(expCheck.dataAvailable, false);
  const hsCheck = await executeTool('getHealthScore', {}, userAId);
  assert.strictEqual(hsCheck.savingsRate, null, 'Savings rate must be null when expenses are missing');
  console.log('[1/10] Missing-expenses honesty check passed');

  // 2. Test unauthorized tool rejection
  let rejected = false;
  try {
    await executeTool('executeRawSql', { sql: 'SELECT * FROM users' }, userAId);
  } catch {
    rejected = true;
  }
  assert.strictEqual(rejected, true, 'Unknown/arbitrary tool must be rejected');
  console.log('[2/10] Unauthorized tool rejection passed');

  // 3-9. Test all 7 required questions in disconnected fallback mode
  const questions = [
    { q: 'what can I invest in', expectIntent: 'investing', mustInclude: ['Index Funds', 'PPF', 'expenses have not been recorded'] },
    { q: 'how do I reduce expenses', expectIntent: 'expenses', mustInclude: ['expenses have not been recorded'] },
    { q: 'do I need more insurance', expectIntent: 'insurance', mustInclude: ['Health Insurance', 'Term Life Insurance'] },
    { q: 'should I prepay my loan', expectIntent: 'loans', mustInclude: ['no loans or liabilities recorded'] },
    { q: 'what happens if my salary stops for 6 months', expectIntent: 'emergency', mustInclude: ['expenses have not been recorded'] },
    { q: 'hi', expectIntent: 'greeting', mustInclude: ['Hello'] },
    { q: 'asdfghjkl qwertzxcvb', expectIntent: 'unsupported', mustInclude: ['rephrase'] },
  ];

  const answers = new Set();
  for (const item of questions) {
    const res = await askCopilot({ userId: userAId, question: item.q });
    assert.strictEqual(res.mode, 'rules-fallback');
    assert.strictEqual(res.banner, DISCONNECTED_BANNER);
    assert.strictEqual(res.intent, item.expectIntent, `Intent mismatch for "${item.q}"`);
    for (const phrase of item.mustInclude) {
      assert(res.answer.toLowerCase().includes(phrase.toLowerCase()), `Missing "${phrase}" in answer for "${item.q}"`);
    }
    answers.add(res.answer);
  }
  assert.strictEqual(answers.size, 7, 'Each of the 7 questions must return a distinct relevant response');
  console.log('[3/10] All 7 distinct question-intent & missing-data tests passed');

  // 4. Test Mocked LLM Provider with real SQL Tool Execution
  const mockProvider = {
    async runWithToolsAndStream({ executeToolCall, onToken }) {
      const inc = await executeToolCall('getIncomeSummary', { months: 6 });
      const msg = `Your recorded monthly income is ₹${inc.monthlyIncome.toLocaleString('en-IN')}.`;
      if (onToken) onToken(msg);
      return msg;
    },
  };
  let streamedTokens = '';
  const mockedRes = await askCopilot({
    userId: userAId,
    question: 'What is my monthly income?',
    providerOverride: mockProvider,
    onToken: (d) => (streamedTokens += d),
  });
  assert.strictEqual(mockedRes.mode, 'ai');
  assert(streamedTokens.includes('90,000'), 'Mocked LLM tool execution must read real ₹90,000 from MySQL');
  console.log('[4/10] Mocked LLM provider with real SQL tool calling passed');

  // 5. Test Provider Error fallback (does not fabricate LLM response)
  const failingProvider = {
    async runWithToolsAndStream() {
      throw new Error('Simulated provider timeout');
    },
  };
  const errFallback = await askCopilot({
    userId: userAId,
    question: 'what can I invest in',
    providerOverride: failingProvider,
  });
  assert.strictEqual(errFallback.mode, 'rules-fallback');
  assert.strictEqual(errFallback.banner, DISCONNECTED_BANNER);
  console.log('[5/10] Provider error fallback passed');

  // 6. Test SSE Streaming endpoint (/api/ai/stream)
  const sseRes = await request('POST', '/api/ai/stream', { question: 'what can I invest in', pageContext: '/investments' }, tokenA);
  assert.strictEqual(sseRes.status, 200);
  assert(String(sseRes.headers['content-type']).includes('text/event-stream'), 'Must return text/event-stream');
  assert(sseRes.raw.includes('event: token') && sseRes.raw.includes('event: done'), 'SSE must emit token and done events');
  console.log('[6/10] SSE streaming endpoint passed');

  // 7. Test User Isolation in conversation history
  const histA = await request('GET', '/api/ai/history', null, tokenA);
  const histB = await request('GET', '/api/ai/history', null, tokenB);
  assert(histA.body.data.length > 0, 'User A should have chat history');
  assert.strictEqual(histB.body.data.length, 0, 'User B must have 0 chat history from User A');
  console.log('[7/10] Conversation memory user isolation passed');

  // Restore env & cleanup
  if (prevKey !== undefined) process.env.AI_API_KEY = prevKey;
  await db.execute('DELETE FROM users WHERE email IN (?, ?)', [emailA, emailB]);
  console.log('[8/10] Cleanup passed');
  console.log('=== ALL AI COPILOT TESTS PASSED ===');
  process.exit(0);
}

runAiTests().catch((err) => {
  console.error('AI TEST FAILED:', err);
  process.exit(1);
});
