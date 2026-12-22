const instructions = 'Translate Vietnamese jewelry product data into natural, clear Japanese for a retail catalog. Preserve all factual attributes. Do not invent materials, gemstones, certifications, origin, price, shipping, guarantees, or claims. Return only the requested JSON fields.';

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['titleJa', 'descriptionJa', 'specificationsJa'],
  properties: {
    titleJa: { type: 'string' },
    descriptionJa: { type: 'string' },
    specificationsJa: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'value'],
        properties: { label: { type: 'string' }, value: { type: 'string' } }
      }
    }
  }
};

function geminiSchema(value) {
  if (Array.isArray(value)) return value.map(geminiSchema);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([key]) => key !== 'additionalProperties')
    .map(([key, item]) => [key, geminiSchema(item)]));
  return value;
}

function activeProvider(env = process.env) {
  const provider = (env.JAPANESE_AI_PROVIDER || 'gemini').trim().toLowerCase();
  if (!['gemini', 'openai'].includes(provider)) throw new Error('JAPANESE_AI_PROVIDER phải là gemini hoặc openai.');
  return {
    name: provider,
    key: provider === 'gemini' ? env.GEMINI_API_KEY : env.OPENAI_API_KEY,
    model: provider === 'gemini' ? (env.GEMINI_JAPANESE_MODEL || 'gemini-3.5-flash-lite') : (env.OPENAI_JAPANESE_MODEL || 'gpt-6.1-terra')
  };
}

function providerError(provider, response, body) {
  const code = String(body?.error?.code || body?.error?.status || body?.error?.type || 'unknown').slice(0, 80);
  const quota = ['insufficient_quota', 'credit_balance_exhausted', 'RESOURCE_EXHAUSTED'].includes(code);
  const error = new Error(response.status === 429
    ? quota ? `${provider} đã hết hạn mức miễn phí hoặc số dư API.` : `${provider} đang giới hạn tốc độ. Hãy thử lại sau.`
    : [401, 403].includes(response.status) ? `${provider} API key không hợp lệ hoặc không có quyền dùng model.`
    : `${provider} trả lỗi HTTP ${response.status}.`);
  error.status = response.status;
  error.code = code;
  error.detail = String(body?.error?.message || '').slice(0, 300);
  return error;
}

async function generateJapanese(config, product, specifications, fetchImpl = fetch) {
  if (!config.key) throw new Error(`Chưa cấu hình ${config.name === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY'}.`);
  const source = JSON.stringify({ name: product.name, description: product.description, material: product.material, specifications });
  let response;
  if (config.name === 'gemini') {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { 'x-goog-api-key': config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [{ text: source }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: geminiSchema(schema) }
      })
    });
  } else {
    response = await fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.model, store: false, reasoning: { effort: 'low' }, input: [
        { role: 'developer', content: instructions }, { role: 'user', content: source }
      ], text: { format: { type: 'json_schema', name: 'japanese_product', strict: true, schema } } })
    });
  }
  if (!response.ok) throw providerError(config.name, response, await response.json().catch(() => ({})));
  const body = await response.json();
  const output = config.name === 'gemini'
    ? body.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('')
    : (body.output || []).flatMap(item => item.content || []).find(item => item.type === 'output_text')?.text;
  if (!output) throw new Error(`${config.name} không trả về nội dung hợp lệ.`);
  const result = JSON.parse(output);
  if (!result.titleJa?.trim() || !result.descriptionJa?.trim() || result.titleJa.length > 180 || result.descriptionJa.length > 20000 || !Array.isArray(result.specificationsJa)) {
    throw new Error('Nội dung tiếng Nhật không hợp lệ.');
  }
  return { titleJa: result.titleJa.trim(), descriptionJa: result.descriptionJa.trim(), specificationsJa: result.specificationsJa };
}

module.exports = { activeProvider, generateJapanese };
