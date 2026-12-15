/**
 * Teams channel alerts for the admin. Microsoft Teams "Workflows" gives a channel a web address
 * ("Post to a channel when a webhook request is received"); the app posts a short card there when someone asks for something.
 *   notify:teams   { url, on: { hostreq, course, retake, crossroads }, log: [{ at, kind, text, ok, error }] }
 * Sending never holds up the person's request: it runs after the answer, with a 10-second limit.
 */
const KEY = 'notify:teams';
export const EVENTS = {
  hostreq: 'New host requests (and requests for more hosting time)',
  course: 'Courses sent for approval',
  retake: 'Retake requests (Knowledge Tests and Self Assessments)',
  crossroads: 'Crossroads join requests',
};
const HOSTS = ['.logic.azure.com', '.powerplatform.com', '.powerautomate.com', '.api.powerplatform.com', '.webhook.office.com'];

export function checkUrl(u) {
  let url;
  try { url = new URL(String(u || '').trim()); } catch { return 'Paste the full web address the Teams workflow gave you (it starts with https://).'; }
  if (url.protocol !== 'https:') return 'The address must start with https://';
  if (!HOSTS.some((h) => url.hostname.endsWith(h))) return 'That does not look like a Teams workflow address. In Teams, use Workflows → "Post to a channel when a webhook request is received" and copy the address it gives you.';
  return '';
}

export function createNotifier(store, { baseUrl = '', fetchImpl = fetch } = {}) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const get = async () => ({ url: '', on: { hostreq: true, course: true, retake: true, crossroads: true }, log: [], ...((await store.get(KEY)) || {}) });

  function card(title, facts, link, linkText) {
    const body = [
      { type: 'TextBlock', text: 'Quiz Live', size: 'Small', weight: 'Bolder', color: 'Accent', spacing: 'None' },
      { type: 'TextBlock', text: title, size: 'Medium', weight: 'Bolder', wrap: true, spacing: 'Small' },
      { type: 'FactSet', facts: facts.filter((f) => f && f[1]).map(([t, v]) => ({ title: t, value: String(v).slice(0, 300) })) },
    ];
    const content = { $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4', body,
      actions: link ? [{ type: 'Action.OpenUrl', title: linkText || 'Open Quiz Live', url: link }] : [] };
    return { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content }] };
  }

  async function post(url, payload) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctl.signal });
      if (!r.ok) return { ok: false, error: `Teams answered ${r.status}` };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.name === 'AbortError' ? 'Teams did not answer in 10 seconds' : 'Could not reach Teams' };
    } finally { clearTimeout(timer); }
  }

  async function record(kind, text, res) {
    const s = await get();
    s.log = [{ at: Date.now(), kind, text, ok: res.ok, error: res.error || '' }, ...(s.log || [])].slice(0, 30);
    await store.put(KEY, s);
  }

  async function send(kind, title, facts, path, linkText) {
    const s = await get();
    if (!s.url || !s.on[kind]) return;
    const res = await post(s.url, card(title, facts, base ? base + path : '', linkText));
    await record(kind, title, res);
  }

  // Called after the app has answered a request with success. `b` is the request body, `out` the answer.
  async function after({ path, method, b = {}, out = {}, user = null }) {
    if (method !== 'POST') return;
    let mm;
    if (path === '/api/host-requests' || path === '/api/host-requests/public') {
      if (!out.id) return;
      const r = (await store.get('hostreq:' + out.id)) || out;
      const extend = r.kind === 'extend';
      return send('hostreq', extend ? `${r.name || r.email} asked for more hosting time` : `${r.name || r.email} asked for hosting access`,
        [['From', `${r.name || ''} (${r.email || ''})`], ['For', r.title], ['Why', r.purpose], ['Until', r.until ? new Date(r.until).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '']],
        '/host', 'Open host requests');
    }
    if ((mm = path.match(/^\/api\/ld\/courses\/([\w-]+)\/submit$/))) {
      const c = out.course || (await store.get('ld:course:' + mm[1]));
      if (!c) return;
      return send('course', `Course sent for approval: ${c.title || 'Untitled'}`,
        [['By', user ? `${user.name || ''} (${user.email || ''})` : ''], ['Note', c.review && c.review.note]], '/host', 'Open Courses');
    }
    if ((mm = path.match(/^\/api\/practice-quiz\/([\w-]+)\/retake-request$/))) {
      const email = String(b.email || '').toLowerCase();
      return send('retake', `${b.name || email} asked to retake a Self Assessment`, [['Who', `${b.name || ''} (${email})`], ['Quiz', await practiceTitle(mm[1])]], '/host', 'Open Quiz Live');
    }
    if ((mm = path.match(/^\/api\/qbank\/t\/([\w-]+)\/retake$/))) {
      if (out.status !== 'pending') return;
      const tid = (await store.get('qb:code:' + mm[1].toUpperCase())) || mm[1];
      const t = await store.get('qb:test:' + tid);
      const email = String(b.email || '').toLowerCase();
      return send('retake', `${b.name || email} asked to retake a Knowledge Test`, [['Who', `${b.name || ''} (${email})`], ['Test', t && t.title]], '/host', 'Open retake requests');
    }
    if ((mm = path.match(/^\/api\/contest\/p\/([A-Za-z0-9]{7})\/request$/))) {
      if (out.status !== 'pending' || !/^Request sent/.test(out.message || '')) return;
      const id = await store.get('ct:code:' + mm[1]);
      const c = id ? await store.get('ct:l:' + id) : null;
      return send('crossroads', `${b.name || b.email} asked to join a Crossroads challenge`,
        [['Who', `${b.name || ''} (${String(b.email || '').toLowerCase()})`], ['Employee ID', b.empId], ['Challenge', c && c.title]], '/host', 'Open Crossroads');
    }
  }
  async function practiceTitle(slug) {
    const id = (await store.get('practiceslug:' + slug)) || slug;
    const q = await store.get('quiz:' + id);
    return q ? q.title : '';
  }

  return {
    after,
    async settings() { const s = await get(); return { url: s.url, on: s.on, log: s.log || [], events: EVENTS }; },
    async save({ url, on }) {
      const s = await get();
      const u = String(url || '').trim();
      if (u) { const err = checkUrl(u); if (err) return { error: err }; }
      s.url = u;
      for (const k of Object.keys(EVENTS)) if (on && k in on) s.on[k] = !!on[k];
      await store.put(KEY, s);
      return { ok: true };
    },
    async test() {
      const s = await get();
      if (!s.url) return { error: 'Paste the Teams workflow address first, and save.' };
      const res = await post(s.url, card('Test message: Teams alerts are working', [['Sent', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST']], base ? base + '/host' : '', 'Open Quiz Live'));
      await record('test', 'Test message', res);
      return res.ok ? { ok: true } : { error: res.error };
    },
  };
}
