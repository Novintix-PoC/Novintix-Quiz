#!/usr/bin/env node
/**
 * Load test: N bot players join a game and answer each question at random times.
 *   node scripts/simulate.js <GAME_CODE> [players=120] [url=http://127.0.0.1:8787]
 */
const code = (process.argv[2] || '').toUpperCase();
const n = Number(process.argv[3]) || 120;
const base = (process.argv[4] || 'http://127.0.0.1:8787').replace(/\/$/, '');
if (!code) { console.error('Usage: node scripts/simulate.js <GAME_CODE> [players] [url]'); process.exit(1); }
const wsUrl = base.replace(/^http/, 'ws') + '/ws';
const first = ['Asha', 'Ravi', 'Priya', 'Arjun', 'Meera', 'Karthik', 'Divya', 'Vikram', 'Lakshmi', 'Suresh', 'Anita', 'Rahul', 'Nisha', 'Deepak', 'Kavya', 'Sam', 'Lee', 'Maria', 'Omar', 'Yuki'];
let joined = 0, answers = 0, errors = 0, closed = 0;

function bot(i) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const acks = new Map();
  const emit = (e, d, cb) => { const id = cb ? ++seq : 0; if (cb) acks.set(id, cb); ws.send(JSON.stringify({ t: 'emit', e, d, id })); };
  const name = `${first[i % first.length]} ${String.fromCharCode(65 + (i % 26))}${Math.floor(i / 26) || ''}`;
  let answeredQ = -1;
  ws.onopen = () => emit('player:join', { code, name, email: Math.random().toString(36).slice(2) + '@novintix.com' }, (r) => { if (r && r.ok) joined++; else { errors++; console.log('join failed:', r && r.error); } });
  ws.onclose = () => { closed++; };
  ws.onerror = () => {};
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'ack') { const f = acks.get(m.id); acks.delete(m.id); if (f) f(m.d); return; }
    if (m.t !== 'evt' || m.e !== 'state') return;
    const st = m.d;
    if (st.state === 'ended') { setTimeout(() => ws.close(), 500); return; }
    if (st.state !== 'question' || st.paused || answeredQ === st.qIndex || !st.question) return;
    answeredQ = st.qIndex;
    const openIn = Math.max(0, st.readyUntil - st.serverNow);
    const delay = openIn + 200 + Math.random() * Math.max(500, st.endsAt - st.readyUntil) * 0.8;
    const q = st.question;
    let answer;
    if (q.type === 'mcq') answer = Math.random() < 0.6 ? 1 : Math.floor(Math.random() * q.options.length);
    else if (q.type === 'tf') answer = Math.random() < 0.6 ? false : true;
    else answer = Math.random() < 0.6 ? 'Au' : 'Ag';
    setTimeout(() => emit('player:answer', { qIndex: st.qIndex, answer }, (r) => { if (r && r.ok) answers++; else errors++; }), delay);
  };
}

for (let i = 0; i < n; i++) setTimeout(() => bot(i), i * 15);
const t = setInterval(() => console.log(`bots joined: ${joined}/${n} · answers sent: ${answers} · errors: ${errors} · closed: ${closed}`), 3000);
process.on('SIGINT', () => { clearInterval(t); process.exit(0); });
