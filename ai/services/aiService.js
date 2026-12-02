const openaiProvider = require('../providers/openaiProvider');
const anthropicProvider = require('../providers/anthropicProvider');
const geminiProvider = require('../providers/geminiProvider');
const { FINANCIAL_TOOLS } = require('../tools/financialTools');
const { executeTool } = require('../tools/toolExecutor');
const { buildSystemPrompt } = require('../prompts/systemPrompt');
const { generateFallbackResponse } = require('../utils/fallbackAssistant');
const conversationService = require('./conversationService');

const DISCONNECTED_BANNER = 'AI is not connected. Configure your AI provider API key in .env.';

const PROVIDERS = {
  openai: openaiProvider,
  anthropic: anthropicProvider,
  gemini: geminiProvider,
};

function getProviderConfig() {
  const envTrim = (val) => String(val || '').trim();
  const provider = envTrim(process.env.AI_PROVIDER || 'openai').toLowerCase();
  const keyByProvider = {
    openai: envTrim(process.env.OPENAI_API_KEY) || envTrim(process.env.AI_API_KEY),
    anthropic: envTrim(process.env.ANTHROPIC_API_KEY) || envTrim(process.env.AI_API_KEY),
    gemini: envTrim(process.env.GEMINI_API_KEY),
  };
  const apiKey = keyByProvider[provider] || '';
  const defaultModels = {
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-5-sonnet-latest',
    gemini: 'gemini-3.5-flash-lite',
  };
  const model = envTrim(process.env.AI_MODEL) || defaultModels[provider] || defaultModels.openai;
  return { provider, apiKey, model };
}

/**
 * Process an AI Copilot question with real LLM tool-calling + streaming,
 * or clean rules-based fallback if AI_API_KEY / provider is missing or errors.
 */
async function askCopilot({
  userId,
  question,
  pageContext,
  onToken,
  onToolEvent,
  signal,
  providerOverride, // used in automated tests for mocking
}) {
  const trimmedQ = String(question || '').trim();
  if (!trimmedQ) {
    throw new Error('Question is required');
  }

  const history = await conversationService.getRecentTurns(userId, 10);
  const { provider, apiKey, model } = getProviderConfig();
  const adapter = providerOverride || PROVIDERS[provider];

  const toolsUsed = [];
  const missingInformation = new Set();

  const executeToolCall = async (toolName, args) => {
    const result = await executeTool(toolName, args, userId);
    if (Array.isArray(result.missingInformation)) {
      result.missingInformation.forEach((m) => missingInformation.add(m));
    }
    const entry = {
      name: toolName,
      args,
      reason: `Fetched ${toolName} for authenticated user`,
      dataReturned: result,
    };
    toolsUsed.push(entry);
    if (onToolEvent) onToolEvent(entry);
    return result;
  };

  // Save user turn
  await conversationService.appendTurn(userId, 'user', trimmedQ, []);

  // If no key or invalid provider, do not pretend to be an LLM
  if ((!apiKey && !providerOverride) || !adapter) {
    const fb = await generateFallbackResponse(trimmedQ, userId);
    if (onToken) {
      onToken(fb.answer);
    }
    await conversationService.appendTurn(userId, 'assistant', fb.answer, fb.toolsUsed);
    return {
      mode: 'rules-fallback',
      connected: false,
      banner: DISCONNECTED_BANNER,
      provider: 'Rules-Based Guidance',
      intent: fb.intent,
      answer: fb.answer,
      whyThisAnswer: {
        toolsUsed: fb.toolsUsed,
        calculations: fb.calculations,
        assumptions: fb.assumptions,
        missingInformation: fb.missingInformation,
      },
    };
  }

  try {
    const messages = [
      ...history.map((h) => ({ role: h.role, content: h.content })),
      { role: 'user', content: trimmedQ },
    ];

    const answer = await adapter.runWithToolsAndStream({
      apiKey,
      model,
      systemPrompt: buildSystemPrompt(pageContext),
      messages,
      tools: FINANCIAL_TOOLS,
      executeToolCall,
      onToken,
      onToolCall: () => {},
      signal,
    });

    await conversationService.appendTurn(userId, 'assistant', answer, toolsUsed.map((t) => ({ name: t.name, reason: t.reason })));

    return {
      mode: 'ai',
      connected: true,
      banner: null,
      provider: `${provider.toUpperCase()} (${model})`,
      answer,
      whyThisAnswer: {
        toolsUsed: toolsUsed.map((t) => ({
          name: t.name,
          reason: t.reason,
          data: t.dataReturned,
        })),
        calculations: ['Derived strictly from MySQL tool results'],
        assumptions: ['Estimates and forecasts depend on historical accuracy'],
        missingInformation: Array.from(missingInformation),
      },
    };
  } catch (err) {
    console.warn('LLM provider failed, switching to rules-based fallback:', err.message);
    const fb = await generateFallbackResponse(trimmedQ, userId);
    if (onToken) {
      onToken(fb.answer);
    }
    await conversationService.appendTurn(userId, 'assistant', fb.answer, fb.toolsUsed);

    return {
      mode: 'rules-fallback',
      connected: false,
      banner: DISCONNECTED_BANNER,
      provider: 'Rules-Based Guidance',
      errorNote: 'External AI provider could not be reached.',
      intent: fb.intent,
      answer: fb.answer,
      whyThisAnswer: {
        toolsUsed: fb.toolsUsed,
        calculations: fb.calculations,
        assumptions: fb.assumptions,
        missingInformation: fb.missingInformation,
      },
    };
  }
}

module.exports = {
  askCopilot,
  getProviderConfig,
  DISCONNECTED_BANNER,
};
