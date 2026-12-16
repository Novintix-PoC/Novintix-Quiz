/**
 * The AI helper used by personal AI feedback: runAI() asks the model for a JSON answer (schema mode first, then plain
 * text with the JSON read out of it), keeps a daily usage count, and falls back from one model to the next.
 * The model names are the app's own names for three sizes; src/azure-openai.js maps them to the Azure OpenAI deployment.
 * (The Dashboard's Team insights, which used to live here too, were retired.)
 */
export const INSIGHTS_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// Models and their cost in neurons per million input / output tokens (Cloudflare Workers AI pricing).
export const MODELS = { big: INSIGHTS_MODEL, small: '@cf/google/gemma-4-26b-a4b-it', tiny: '@cf/meta/llama-3.1-8b-instruct-fp8-fast' };
const RATES = { [MODELS.big]: [26668, 204805], [MODELS.small]: [9091, 27273], [MODELS.tiny]: [4119, 34868] };
// Stay inside the free daily allowance (10,000 neurons, reset at 00:00 UTC = 5:30 am IST), with a margin.
export const DAILY_NEURONS = 9000;
const dayKey = () => 'ai:usage:' + new Date().toISOString().slice(0, 10);
export async function aiUsage(store) { return (store && (await store.get(dayKey()))) || { neurons: 0, calls: 0 }; }

// Ask Workers AI for a JSON report: JSON-schema mode first, then plain (reading the JSON out of the text).
// `clean` validates and trims the reply; it returns null when the reply is not usable. With `store`, every call is
// counted against the daily free allowance and refused (before calling) when `estimate` would go over it.
export async function runAI(env, { system, user, schema, clean, maxTokens = 1800, models = [INSIGHTS_MODEL], store = null, estimate = 900 }) {
  if (!env || !env.AI || typeof env.AI.run !== 'function') throw new Error('Workers AI is not connected (no AI binding).');
  if (store) {
    const u = await aiUsage(store);
    if (u.neurons + estimate > DAILY_NEURONS) throw new Error("Today's free AI allowance is used up (it resets at 5:30 am IST).");
  }
  const parse = (t) => { if (t && typeof t === 'object') return t; const s = String(t || ''); const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const count = async (model, res) => {
    if (!store) return;
    const [ri, ro] = RATES[model] || RATES[MODELS.big];
    const us = res && res.usage;
    const n = us && Number.isFinite(us.prompt_tokens) ? (us.prompt_tokens * ri + (us.completion_tokens || 0) * ro) / 1e6 : estimate;
    const u = await aiUsage(store);
    await store.put(dayKey(), { neurons: Math.round((u.neurons + n) * 10) / 10, calls: u.calls + 1 });
  };
  let last;
  for (const model of models) {
    for (const opts of [{ response_format: { type: 'json_schema', json_schema: schema } }, {}]) {
      try {
        const res = await env.AI.run(model, { messages, max_tokens: maxTokens, temperature: 0.3, ...opts });
        await count(model, res);
        const r = clean(parse(res && (res.response ?? res.result ?? res)));
        if (r) return { ...r, _model: model };
        last = new Error('The AI reply could not be read.');
      } catch (e) { last = e; }
    }
  }
  throw last || new Error('No reply from the AI.');
}
