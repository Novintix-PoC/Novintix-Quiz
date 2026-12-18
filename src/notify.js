/**
 * Teams channel alerts for the admin. Microsoft Teams "Workflows" gives a channel a web address
 * ("Post to a channel when a webhook request is received"); the app posts a short card there when someone asks for something.
 *   notify:teams   { url, on: { hostreq, retake }, players, log: [{ at, kind, text, ok, error }] }
 *     players: the address of the admin's "message each player" workflow (one personal Teams chat per person, from the Workflows bot).
 * When a Quiz Battle, Knowledge Test or Self Assessment opens, the host can tell the people in its groups: a personal message
 * to each (players workflow) and a post in each group's own Teams chat (the group's teamsUrl).
 * Sending never holds up the person's request: it runs after the answer, with a 10-second limit.
 */
const KEY = 'notify:teams';
export const EVENTS = {
  hostreq: 'New host requests (and requests for more hosting time)',
  retake: 'Retake requests (Self Assessments)',
  health: 'System warnings (storage over 80%, database not answering, many errors)',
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
  // The site's address for the buttons on the cards: BASE_URL, unless it is a localhost address (only for running on a PC);
  // then the address people actually use, learned from their requests (seen()).
  const configured = String(baseUrl || '').replace(/\/+$/, '');
  const local = (u) => /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u);
  let learned = '';
  const site = () => (configured && !local(configured) ? configured : learned || configured);
  // New kinds of alert are on unless the admin turned them off (settings saved before a kind existed do not name it).
  const get = async () => { const v = (await store.get(KEY)) || {}; return { url: '', log: [], ...v, on: { hostreq: true, retake: true, health: true, ...(v.on || {}) } }; };

  function card(title, facts, link, linkText) {
    const body = [
      { type: 'TextBlock', text: 'Novintix Quiz Platform', size: 'Small', weight: 'Bolder', color: 'Accent', spacing: 'None' },
      { type: 'TextBlock', text: title, size: 'Medium', weight: 'Bolder', wrap: true, spacing: 'Small' },
      { type: 'FactSet', facts: facts.filter((f) => f && f[1]).map(([t, v]) => ({ title: t, value: String(v).slice(0, 300) })) },
    ];
    const content = { $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4', body,
      actions: link ? [{ type: 'Action.OpenUrl', title: linkText || 'Open Novintix Quiz Platform', url: link }] : [] };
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
    const res = await post(s.url, card(title, facts, site() ? site() + path : '', linkText));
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
    if ((mm = path.match(/^\/api\/practice-quiz\/([\w-]+)\/retake-request$/))) {
      const email = String(b.email || '').toLowerCase();
      return send('retake', `${b.name || email} asked to retake a Self Assessment`, [['Who', `${b.name || ''} (${email})`], ['Quiz', await practiceTitle(mm[1])]], '/host', 'Open Novintix Quiz Platform');
    }
    if ((mm = path.match(/^\/api\/qbank\/t\/([\w-]+)\/retake$/))) {
      if (out.status !== 'pending') return;
      const tid = (await store.get('qb:code:' + mm[1].toUpperCase())) || mm[1];
      const t = await store.get('qb:test:' + tid);
      const email = String(b.email || '').toLowerCase();
      return send('retake', `${b.name || email} asked to retake a Self Assessment`, [['Who', `${b.name || ''} (${email})`], ['Test', t && t.title]], '/host', 'Open retake requests');
    }
  }
  async function practiceTitle(slug) {
    const id = (await store.get('practiceslug:' + slug)) || slug;
    const q = await store.get('quiz:' + id);
    return q ? q.title : '';
  }

  // A quiz is open: tell people in Teams. what = { kindLabel, title, host, code, link, minutes }, people = [{ email, name }],
  // chats = [{ name, url }]. Returns what was sent and what failed.
  async function announce({ what, people = [], chats = [], personal, inChats }) {
    const s = await get();
    const facts = [['Host', what.host], ['Code', what.code], ['Time', what.minutes ? `${what.minutes} minutes in total` : '']];
    const title = `${what.kindLabel}: ${what.title}`;
    const c = card(`${title} is open`, facts, what.link, 'Join now');
    const out = { people: 0, chats: [], errors: [] };
    if (personal && people.length) {
      if (!s.players) out.errors.push('Personal messages are not set up. The admin adds the workflow in Menu → Teams alerts.');
      else {
        const list = people.slice(0, 1000).map((p) => ({ email: p.email, name: p.name || '' }));
        // The players workflow posts "card" to each of "recipients" in a chat with the Workflows bot.
        const res = await post(s.players, { ...c, recipients: list, card: c.attachments[0].content, title, link: what.link, code: what.code });
        await record('players', `${title}: ${list.length} ${list.length === 1 ? 'person' : 'people'}`, res);
        if (res.ok) out.people = list.length; else out.errors.push(`Personal messages: ${res.error}`);
      }
    }
    if (inChats) {
      for (const ch of chats) {
        const res = await post(ch.url, c);
        await record('chat', `${title}: ${ch.name} chat`, res);
        if (res.ok) out.chats.push(ch.name); else out.errors.push(`${ch.name} chat: ${res.error}`);
      }
    }
    return out;
  }

  // Something was shared with these people: a personal message to each, if the players workflow is set up.
  async function sharedWith({ people, what, title, link, by }) {
    const s = await get();
    if (!s.players || !people.length) return { skipped: true };
    const head = `${by} shared ${what === 'dashboard' ? 'a Dashboard' : 'a ' + what} with you`;
    const c = card(head, [['Name', title], ['What you can do', { dashboard: 'View its rankings', quiz: 'Launch it and run its Quiz Battle', 'question bank': 'Run Knowledge Tests from it' }[what] || 'Open it']], site() ? site() + link : '', 'Open Novintix Quiz Platform');
    const list = people.slice(0, 1000);
    const res = await post(s.players, { ...c, recipients: list, card: c.attachments[0].content, title: head, link: site() ? site() + link : '' });
    await record('share', `${head}: ${title} (${list.length} ${list.length === 1 ? 'person' : 'people'})`, res);
    return res;
  }

  // Panel review of Self Assessments: a personal message to each person (reviewers when someone is waiting; the person
  // when their result is released), if the personal-messages workflow is set up.
  async function personal({ people, title, facts = [], link = '', linkText = 'Open Novintix Quiz Platform', kind = 'review' }) {
    const s = await get();
    const list = [...new Set((people || []).map((x) => String(x || '').toLowerCase()).filter(Boolean))].slice(0, 1000);
    if (!s.players || !list.length) return { skipped: true };
    const url = site() && link ? site() + link : '';
    const c = card(title, facts, url, linkText);
    // Same shape as announcements: the workflow reads item()?['email'] for each recipient.
    const res = await post(s.players, { ...c, recipients: list.map((email) => ({ email, name: '' })), card: c.attachments[0].content, title, link: url });
    await record(kind, `${title} (${list.length} ${list.length === 1 ? 'person' : 'people'})`, res);
    return res;
  }

  // A warning from System status (src/status.js), to the admin's channel.
  async function health(title, facts = []) { return send('health', `⚠️ ${title}`, [...facts, ['Checked', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST']], '/host?view=status', 'Open System status'); }

  return {
    after,
    announce,
    health,
    sharedWith,
    personal,
    site,
    seen(origin) { if (origin && !local(origin) && /^https?:\/\//.test(origin)) learned = origin.replace(/\/+$/, ''); },
    async playersSet() { return !!(await get()).players; },
    async settings() { const s = await get(); return { url: s.url, on: s.on, players: s.players || '', log: s.log || [], events: EVENTS }; },
    async save({ url, on, players }) {
      const s = await get();
      const u = String(url || '').trim();
      if (u) { const err = checkUrl(u); if (err) return { error: err }; }
      if (players !== undefined) {
        const pu = String(players || '').trim();
        if (pu) { const err = checkUrl(pu); if (err) return { error: 'Personal messages: ' + err }; }
        s.players = pu;
      }
      if (url !== undefined) s.url = u;
      for (const k of Object.keys(EVENTS)) if (on && k in on) s.on[k] = !!on[k];
      await store.put(KEY, s);
      return { ok: true };
    },
    // A personal test message to the admin, through the players workflow.
    async testPlayers(me) {
      const s = await get();
      if (!s.players) return { error: 'Paste the personal-messages workflow address first, and save.' };
      const r = await announce({ what: { kindLabel: 'Test message', title: 'Personal Teams messages are working', host: me.name || me.email, code: '', link: site() ? site() + '/host' : '' }, people: [{ email: me.email, name: me.name }], personal: true });
      return r.people ? { ok: true } : { error: r.errors[0] || 'Not sent' };
    },
    async test() {
      const s = await get();
      if (!s.url) return { error: 'Paste the Teams workflow address first, and save.' };
      const res = await post(s.url, card('Test message: Teams alerts are working', [['Sent', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST']], site() ? site() + '/host' : '', 'Open Novintix Quiz Platform'));
      await record('test', 'Test message', res);
      return res.ok ? { ok: true } : { error: res.error };
    },
  };
}
