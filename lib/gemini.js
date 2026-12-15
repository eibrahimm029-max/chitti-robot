export class GeminiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
  }
}

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

// Calls the Gemini API from the server. The key never reaches the browser.
// `fetchImpl` is only replaced in tests.
export async function askGemini({ prompt, system, apiKey, model, fetchImpl = fetch }) {
  if (!apiKey) throw new GeminiError('not_configured', 'Gemini API key is not set on the server.');
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  let res;
  try {
    res = await fetchImpl(`${ENDPOINT}/${encodeURIComponent(model || 'gemini-2.5-flash')}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
    });
  } catch {
    throw new GeminiError('network', 'Could not reach Gemini.');
  }

  if (res.status === 429) throw new GeminiError('rate_limited', 'Gemini is busy or the quota is used up.');
  if (res.status === 400 || res.status === 403) {
    throw new GeminiError('rejected', 'Gemini rejected the request. Check the API key and model name.');
  }
  if (!res.ok) throw new GeminiError('upstream', `Gemini returned status ${res.status}.`);

  const data = await res.json();
  if (data?.promptFeedback?.blockReason) {
    throw new GeminiError('blocked', 'The request was blocked by Gemini safety filters.');
  }
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p) => p?.text ?? '').join('').trim() : '';
  if (!text) throw new GeminiError('empty', 'Gemini returned no text.');
  return text;
}
