const { GoogleGenAI } = require('@google/genai');

async function runWithToolsAndStream({
  apiKey,
  model = 'gemini-2.0-flash',
  systemPrompt,
  messages,
  tools,
  executeToolCall,
  onToken,
  onToolCall,
  signal,
}) {
  const ai = new GoogleGenAI({ apiKey });
  const functionDeclarations = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: t.parameters,
  }));

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  let finalText = '';

  for (let round = 0; round < 5; round++) {
    if (signal?.aborted) break;

    const responseStream = await ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction: systemPrompt,
        tools: [{ functionDeclarations }],
      },
    });

    const functionCalls = [];
    const modelParts = [];

    for await (const chunk of responseStream) {
      if (signal?.aborted) break;
      if (chunk.text) {
        finalText += chunk.text;
        if (onToken) onToken(chunk.text);
        modelParts.push({ text: chunk.text });
      }
      if (chunk.functionCalls && chunk.functionCalls.length > 0) {
        for (const fc of chunk.functionCalls) {
          functionCalls.push(fc);
          modelParts.push({ functionCall: fc });
        }
      }
    }

    if (functionCalls.length === 0) {
      break;
    }

    contents.push({ role: 'model', parts: modelParts });

    const responseParts = [];
    for (const fc of functionCalls) {
      const args = fc.args || {};
      if (onToolCall) onToolCall(fc.name, args);
      const result = await executeToolCall(fc.name, args);
      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: result,
        },
      });
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  return finalText;
}

module.exports = { runWithToolsAndStream };
