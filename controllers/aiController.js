const { askCopilot, getProviderConfig, DISCONNECTED_BANNER } = require('../ai/services/aiService');
const conversationService = require('../ai/services/conversationService');

const getAiStatus = async (req, res) => {
  const { provider, apiKey, model } = getProviderConfig();
  const connected = Boolean(apiKey);
  res.json({
    success: true,
    connected,
    provider: connected ? provider : 'rules-fallback',
    model: connected ? model : null,
    banner: connected ? null : DISCONNECTED_BANNER,
  });
};

const getConversationHistory = async (req, res) => {
  try {
    const turns = await conversationService.getRecentTurns(req.user.id, 10);
    res.json({ success: true, data: turns });
  } catch (error) {
    console.error('Get AI history error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to fetch conversation history' });
  }
};

const clearConversationHistory = async (req, res) => {
  try {
    await conversationService.clearHistory(req.user.id);
    res.json({ success: true, message: 'Conversation history cleared' });
  } catch (error) {
    console.error('Clear AI history error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to clear conversation history' });
  }
};

const chatJson = async (req, res) => {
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
      ...result,
    });
  } catch (error) {
    console.error('AI chat error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to process AI request' });
  }
};

const chatStream = async (req, res) => {
  const { question, pageContext } = req.body || {};
  if (!question || !String(question).trim()) {
    return res.status(400).json({ success: false, message: 'Question is required' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  let closed = false;

  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
      abortController.abort();
    }
  });

  const sendEvent = (eventName, payload) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const result = await askCopilot({
      userId: req.user.id,
      question: String(question).trim(),
      pageContext,
      signal: abortController.signal,
      onToolEvent: (toolInfo) => {
        sendEvent('tool', { name: toolInfo.name, reason: toolInfo.reason });
      },
      onToken: (delta) => {
        sendEvent('token', { delta });
      },
    });

    sendEvent('done', {
      mode: result.mode,
      connected: result.connected,
      banner: result.banner,
      provider: result.provider,
      whyThisAnswer: result.whyThisAnswer,
    });
  } catch (error) {
    if (!closed) {
      sendEvent('error', { message: 'Unable to complete AI response' });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
};

module.exports = {
  getAiStatus,
  getConversationHistory,
  clearConversationHistory,
  chatJson,
  chatStream,
};
