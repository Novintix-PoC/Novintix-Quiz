/**
 * Azure OpenAI in the shape the app expects from Cloudflare Workers AI: AI.run(model, { messages, max_tokens,
 * temperature, response_format }) → { response, usage: { prompt_tokens, completion_tokens } }.
 * The app's model names map to Azure deployments:
 *   big (Team / Crossroads insights) → AZURE_OPENAI_DEPLOYMENT_BIG, small (personal feedback) → AZURE_OPENAI_DEPLOYMENT_SMALL.
 * Auth: AZURE_OPENAI_API_KEY for now (managed identity in phase 2).
 */
import { MODELS } from './insights.js';

export function createAzureAI(env) {
  const endpoint = String(env.AZURE_OPENAI_ENDPOINT || '').replace(/\/$/, '');
  const key = env.AZURE_OPENAI_API_KEY || '';
  const version = env.AZURE_OPENAI_API_VERSION || '2024-10-21';
  const big = env.AZURE_OPENAI_DEPLOYMENT_BIG || env.AZURE_OPENAI_DEPLOYMENT || '';
  const small = env.AZURE_OPENAI_DEPLOYMENT_SMALL || big;
  if (!endpoint || !key || !big) return null; // not configured: the app writes its reports without AI
  const deploymentFor = (model) => (model === MODELS.small || model === MODELS.tiny ? small : big);
  return {
    async run(model, input) {
      const body = { messages: input.messages, temperature: input.temperature ?? 0.3, max_tokens: input.max_tokens || 1500 };
      if (input.response_format && input.response_format.type === 'json_schema') {
        body.response_format = { type: 'json_schema', json_schema: { name: 'report', schema: input.response_format.json_schema, strict: false } };
      }
      const res = await fetch(`${endpoint}/openai/deployments/${encodeURIComponent(deploymentFor(model))}/chat/completions?api-version=${encodeURIComponent(version)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'api-key': key }, body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && data.error.message) || `Azure OpenAI error ${res.status}`);
      const msg = data.choices && data.choices[0] && data.choices[0].message;
      return { response: msg ? msg.content : '', usage: data.usage || null };
    },
  };
}
