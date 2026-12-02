const { getUserFinancialSnapshot } = require('../services/financialAnalytics');
const { askCopilot } = require('../ai/services/aiService');

// ─── GET /api/analytics/summary ───────────────────────────────────────────────
const getAnalyticsSummary = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const snapshot = await getUserFinancialSnapshot(req.user.id, { startDate, endDate });
    res.json({ success: true, data: snapshot });
  } catch (error) {
    console.error('Analytics summary error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to compute financial analytics' });
  }
};

// ─── POST /api/analytics/assistant ────────────────────────────────────────────
const askFinancialAssistant = async (req, res) => {
  try {
    const { question, pageContext } = req.body;
    if (!question || !String(question).trim()) {
      return res.status(400).json({ success: false, message: 'Question is required' });
    }

    const result = await askCopilot({
      userId: req.user.id,
      question: String(question).trim(),
      pageContext,
    });

    res.json({
      success: true,
      mode: result.mode,
      connected: result.connected,
      banner: result.banner,
      provider: result.provider,
      answer: result.answer,
      whyThisAnswer: result.whyThisAnswer,
    });
  } catch (error) {
    console.error('Assistant error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to process financial question' });
  }
};

module.exports = { getAnalyticsSummary, askFinancialAssistant };
