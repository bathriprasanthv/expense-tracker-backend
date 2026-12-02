const OpenAI = require('openai');

async function runWithToolsAndStream({
  apiKey,
  model = 'gpt-4o-mini',
  systemPrompt,
  messages,
  tools,
  executeToolCall,
  onToken,
  onToolCall,
  signal,
}) {
  const client = new OpenAI({ apiKey });
  const openaiTools = tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const convo = [
    { role: 'system', content: systemPrompt },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  let finalText = '';

  for (let round = 0; round < 5; round++) {
    if (signal?.aborted) break;

    const stream = await client.chat.completions.create(
      {
        model,
        messages: convo,
        tools: openaiTools,
        tool_choice: 'auto',
        stream: true,
      },
      { signal }
    );

    let roundText = '';
    const toolCallsMap = {};

    for await (const chunk of stream) {
      if (signal?.aborted) break;
      const choice = chunk.choices?.[0];
      if (!choice) continue;

      const delta = choice.delta;
      if (delta?.content) {
        roundText += delta.content;
        finalText += delta.content;
        if (onToken) onToken(delta.content);
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          if (!toolCallsMap[idx]) {
            toolCallsMap[idx] = { id: tc.id || `call_${round}_${idx}`, name: '', arguments: '' };
          }
          if (tc.id) toolCallsMap[idx].id = tc.id;
          if (tc.function?.name) toolCallsMap[idx].name += tc.function.name;
          if (tc.function?.arguments) toolCallsMap[idx].arguments += tc.function.arguments;
        }
      }
    }

    const toolCalls = Object.values(toolCallsMap);
    if (toolCalls.length === 0) {
      break;
    }

    convo.push({
      role: 'assistant',
      content: roundText || null,
      tool_calls: toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.arguments },
      })),
    });

    for (const tc of toolCalls) {
      let parsedArgs = {};
      try {
        parsedArgs = tc.arguments ? JSON.parse(tc.arguments) : {};
      } catch {
        parsedArgs = {};
      }
      if (onToolCall) onToolCall(tc.name, parsedArgs);
      const result = await executeToolCall(tc.name, parsedArgs);
      convo.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }

  return finalText;
}

module.exports = { runWithToolsAndStream };
