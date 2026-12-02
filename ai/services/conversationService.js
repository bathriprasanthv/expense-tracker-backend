const db = require('../../db');

async function getRecentTurns(userId, limit = 10) {
  const safeLimit = Math.max(1, Math.min(20, Number(limit) || 10));
  const [rows] = await db.execute(
    `SELECT id, role, content, tools_used, created_at
     FROM ai_conversations
     WHERE user_id = ?
     ORDER BY id DESC
     LIMIT ${safeLimit}`,
    [Number(userId)]
  );
  return rows.reverse().map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    toolsUsed: r.tools_used ? (typeof r.tools_used === 'string' ? JSON.parse(r.tools_used) : r.tools_used) : [],
    createdAt: r.created_at,
  }));
}

async function appendTurn(userId, role, content, toolsUsed = []) {
  await db.execute(
    `INSERT INTO ai_conversations (user_id, role, content, tools_used)
     VALUES (?, ?, ?, ?)`,
    [Number(userId), role, String(content || ''), JSON.stringify(toolsUsed || [])]
  );
}

async function clearHistory(userId) {
  await db.execute('DELETE FROM ai_conversations WHERE user_id = ?', [Number(userId)]);
}

module.exports = { getRecentTurns, appendTurn, clearHistory };
