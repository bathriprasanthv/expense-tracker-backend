const Anthropic = require('@anthropic-ai/sdk');

async function runWithToolsAndStream({
  apiKey,
  model = 'claude-3-5-sonnet-latest',
  systemPrompt,
  messages,
  tools,
  executeToolCall,
  onToken,
  onToolCall,
  signal,
}) {
  const client = new Anthropic({ apiKey });
  const anthropicTools = tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));

  const convo = messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.content,
  }));

  let finalText = '';

  for (let round = 0; round < 5; round++) {
    if (signal?.aborted) break;

    const stream = client.messages.stream(
      {
        model,
        max_tokens: 1400,
        system: systemPrompt,
        messages: convo,
        tools: anthropicTools,
      },
      { signal }
    );

    stream.on('text', (text) => {
      finalText += text;
      if (onToken) onToken(text);
    });

    const response = await stream.finalMessage();
    const toolUses = (response.content || []).filter((b) => b.type === 'tool_use');

    if (toolUses.length === 0) {
      break;
    }

    convo.push({ role: 'assistant', content: response.content });

    const toolResults = [];
    for (const tu of toolUses) {
      if (onToolCall) onToolCall(tu.name, tu.input || {});
      const result = await executeToolCall(tu.name, tu.input || {});
      toolResults.push({
        type: 'tool_result',
        tool_use_id: tu.id,
        content: JSON.stringify(result),
      });
    }

    convo.push({ role: 'user', content: toolResults });
  }

  return finalText;
}

module.exports = { runWithToolsAndStream };
