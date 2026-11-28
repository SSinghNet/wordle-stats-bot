import Groq from 'groq-sdk';

export function createGroq({ groqApiKey }) {
  // One retry inside the SDK; the roast queue handles longer outages.
  return new Groq({ apiKey: groqApiKey, maxRetries: 1, timeout: 30_000 });
}

/** Returns the model's text, or throws if the reply is empty. */
export async function complete(groq, model, messages) {
  const params = { model, messages, temperature: 1, max_completion_tokens: 1024 };
  // GPT-OSS models reason before answering; keep that short.
  if (model.startsWith('openai/gpt-oss')) params.reasoning_effort = 'low';

  const response = await groq.chat.completions.create(params);
  const text = response.choices[0]?.message?.content?.trim();
  if (!text) throw new Error('Groq returned an empty reply');
  return text;
}
