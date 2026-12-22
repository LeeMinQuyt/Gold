const assert = require('node:assert/strict');
const { activeProvider, generateJapanese } = require('../src/modules/admin/japanese-ai-provider');

const source = { name: 'Nhẫn bạc', description: 'Nhẫn bạc 925 đính đá CZ.', material: 'Bạc 925' };
const translated = { titleJa: 'シルバーリング', descriptionJa: 'シルバー925とCZのリングです。', specificationsJa: [{ label: '素材', value: 'シルバー925' }] };

async function main() {
  assert.equal(activeProvider({ GEMINI_API_KEY: 'test-gemini', OPENAI_API_KEY: 'test-openai' }).name, 'gemini');
  assert.equal(activeProvider({ JAPANESE_AI_PROVIDER: 'openai', OPENAI_API_KEY: 'test-openai' }).name, 'openai');
  let requests = 0;
  const gemini = await generateJapanese({ name: 'gemini', key: 'test-gemini', model: 'gemini-3.5-flash-lite' }, source, [], async (url, options) => {
    requests++;
    assert.match(url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent/);
    assert.equal(options.headers['x-goog-api-key'], 'test-gemini');
    assert.equal(JSON.parse(options.body).generationConfig.responseMimeType, 'application/json');
    assert.equal(JSON.stringify(JSON.parse(options.body).generationConfig.responseSchema).includes('additionalProperties'), false);
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(translated) }] } }] }) };
  });
  assert.deepEqual(gemini, translated);
  assert.equal(requests, 1);
  const openai = await generateJapanese({ name: 'openai', key: 'test-openai', model: 'gpt-6.1-terra' }, source, [], async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.headers.Authorization, 'Bearer test-openai');
    return { ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(translated) }] }] }) };
  });
  assert.deepEqual(openai, translated);
  await assert.rejects(generateJapanese({ name: 'gemini', key: '', model: 'gemini-3.5-flash-lite' }, source, []), /GEMINI_API_KEY/);
  console.log('PASS Gemini/OpenAI provider configuration, request and response parsing');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
