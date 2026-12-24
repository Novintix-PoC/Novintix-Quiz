/**
 * Question-bank tests. A host keeps topic banks (for example "Excel"). Each bank holds questions with a
 * category (a subtopic, for example "Shortcuts") and a difficulty (easy, medium, hard).
 * A test draws from one bank: a fixed number of questions for each row (category + difficulty), the same
 * for every player, but a different random set. Each question has its own timer, enforced on the server.
 * Correct answers never leave the server until the feedback PDF, which a player gets after finishing.
 *
 * Question types: mcq (one or more right options), tf, text (typed answer), match (pairs), pic (tap a box).
 *
 * Storage keys (in the Hub's storage):
 *   qb:banks:<owner>            { banks: [{ id, name, createdAt }] }  (the first bank is always "main")
 *   qb:bank:<owner>             questions of the "main" bank: { questions: [...] }
 *   qb:bank:<owner>:<bankId>    questions of another bank
 *   qb:test:<id>                test settings (includes its 10-character code and its bank)
 *   qb:code:<CODE>              the test id for a test code
 *   qb:attempt:<id>             one player's attempt (holds answers, never sent to players)
 *   qb:used:<test>:<email>      the attempt id, so each email takes a test once
 *   qb:retake:<id>              a retake request: pending, approved, declined or used
 *   qb:retakeof:<test>:<email>  the open retake request id for that email
 */
import { markAnswer, share, essayMax, pointsFor, percentOf, isRight } from './marking.js';
import { isShared } from './sharing.js';

export function createQbank(h) {
  const { normalizeQuiz, str, json, randHex, clampInt, normText } = h;

  const MAIN = 'main';
  const BANKS = (owner) => 'qb:banks:' + owner;
  const BANK = (owner, bank = MAIN) => (bank === MAIN ? 'qb:bank:' + owner : 'qb:bank:' + owner + ':' + bank);
  const TEST = (id) => 'qb:test:' + id;
  const CODE = (c) => 'qb:code:' + c;
  const ATT = (id) => 'qb:attempt:' + id;
  const USED = (t, email) => 'qb:used:' + t + ':' + email;
  const RETAKE = (id) => 'qb:retake:' + id;
  const RETAKE_OF = (t, email) => 'qb:retakeof:' + t + ':' + email;
  const QT = (quizId) => 'qb:quiztest:' + quizId; // a quiz's Self Assessment (its test id)
  const GRACE_MS = 1500; // a late answer within this grace still counts
  // After the right answer is shown: 30 seconds to read it before the next question's time starts.
  // (Local test runs only, with the test sign-in on, may shorten it.)
  const REVIEW_MS = process.env.TEST_SIGNIN === '1' && Number(process.env.TEST_REVIEW_MS) > 0 ? Number(process.env.TEST_REVIEW_MS) : 30000;
  const MAX_DRAW = 100;
  const MAX_BANKS = 20;
  const TYPES = ['mcq', 'tf', 'text', 'match', 'pic'];
  const LEVELS = ['easy', 'medium', 'hard'];
  // 10-character test codes: no look-alike characters (0, O, 1, I, L).
  const CODE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const CODE_LEN = 10;

  const randomFrom = (alpha, n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => alpha[x % alpha.length]).join('');
  async function newTestCode(store) {
    for (;;) {
      const c = randomFrom(CODE_ALPHA, CODE_LEN);
      if (!(await store.get(CODE(c)))) return c;
    }
  }
  const istText = (ms) => {
    if (!ms) return '';
    const d = new Date(ms + 330 * 60 * 1000); // India time, no daylight saving
    return d.toISOString().slice(0, 16).replace('T', ' ') + ' IST';
  };

  async function bankList(store, owner) {
    const idx = (await store.get(BANKS(owner))) || { banks: [] };
    if (!idx.banks.some((b) => b.id === MAIN)) idx.banks.unshift({ id: MAIN, name: 'Question bank', createdAt: 0 });
    return idx.banks;
  }
  async function bankFor(store, owner, id) {
    const banks = await bankList(store, owner);
    return banks.find((b) => b.id === (id || MAIN)) || null;
  }
  async function bankQuestions(store, owner, bankId) {
    return ((await store.get(BANK(owner, bankId || MAIN))) || {}).questions || [];
  }

  // A test is found by its code, or by its old id (links made before codes existed still work).
  async function resolveTest(store, key) {
    const tid = (await store.get(CODE(String(key).toUpperCase()))) || key;
    const t = await store.get(TEST(tid));
    if (t) return t;
    // An older Self Assessment link (8 characters, or the quiz id): the quiz's Self Assessment now.
    const quizId = (await store.get('practiceslug:' + String(key).toLowerCase())) || key;
    const qt = await store.get(QT(quizId));
    return qt ? store.get(TEST(qt)) : null;
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const r = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
      const j = Math.floor(r * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Validate one question with the live quiz rules (all five types), plus category and difficulty.
  const tfLabelsOf = (q) => { const l = q && Array.isArray(q.tfLabels) ? q.tfLabels.map((x) => String(x || '').trim()) : []; return l.length === 2 && l[0] && l[1] ? l : ['True', 'False']; };
  function cleanQuestion(b) {
    const category = str(b.category || b.tag, 40);
    if (!category) return { error: 'Add a category for this question, for example "Excel" or "Safety".' };
    const difficulty = LEVELS.includes(b.difficulty) ? b.difficulty : 'medium';
    const type = TYPES.includes(b.type) ? b.type : 'mcq';
    const { quiz, errors } = normalizeQuiz({
      questions: [{
        type, text: b.text, rationale: b.rationale, options: b.options, correct: b.correct,
        accepted: b.accepted, open: b.open, pairs: b.pairs, image: b.image, target: b.target, aspect: b.aspect, tfLabels: b.tfLabels,
      }],
    });
    if (errors.length) return { error: errors[0] };
    const q = quiz.questions[0];
    const out = { id: randHex(8), category, difficulty, type: q.type, text: q.text, rationale: q.rationale || '' };
    if (q.image && q.type !== 'pic') out.image = q.image; // optional picture shown with the question
    if (q.type === 'mcq') Object.assign(out, { options: q.options, correct: q.correct });
    if (q.type === 'tf') { out.correct = q.correct; if (q.tfLabels) out.tfLabels = q.tfLabels; }
    if (q.type === 'text') Object.assign(out, { open: !!q.open, accepted: q.accepted || [] });
    if (q.type === 'match') out.pairs = q.pairs;
    if (q.type === 'pic') Object.assign(out, { image: q.image, target: q.target, aspect: q.aspect });
    return { q: out };
  }

  // What a player may see of a question at the moment they are asked it. Never the answer key.
  function publicQuestion(q) {
    // The optional picture of any question goes with it (a "click the picture" question sends its picture below).
    const base = { id: q.id, category: q.category, difficulty: q.difficulty, type: q.type, text: q.text, ...(q.image ? { image: q.image } : {}) };
    if (q.type === 'mcq') return { ...base, options: q.options, multi: q.correct.length > 1 };
    if (q.type === 'tf') return { ...base, labels: tfLabelsOf(q) };
    if (q.type === 'text') return base;
    if (q.type === 'essay') return { ...base, maxWords: q.maxWords || 300 };
    if (q.type === 'pic') return { ...base, image: q.image, aspect: q.aspect };
    if (q.type === 'match') {
      return {
        ...base,
        lefts: q.pairs.map((p) => ({ text: p.left, image: p.leftImage || '' })),
        rights: q.order.map((i) => ({ text: q.pairs[i].right, image: q.pairs[i].rightImage || '' })),
      };
    }
    return base;
  }

  // Does the answer fit the question? Returns true or false.
  function isCorrect(q, answer) {
    if (answer === null || answer === undefined) return false;
    if (q.type === 'tf') return typeof answer === 'boolean' && answer === q.correct;
    if (q.type === 'mcq') {
      if (!Array.isArray(answer) || !answer.length) return false;
      const picked = [...new Set(answer.map(Number))].sort((a, b) => a - b);
      const right = [...q.correct].sort((a, b) => a - b);
      return picked.length === right.length && picked.every((x, i) => x === right[i]);
    }
    if (q.type === 'text') {
      const a = normText(String(answer)).trim();
      if (!a) return false;
      return q.open || q.accepted.some((x) => normText(x).trim() === a);
    }
    if (q.type === 'match') {
      // answer[i] = the position in the shuffled right column chosen for left item i
      if (!Array.isArray(answer) || answer.length !== q.key.length) return false;
      return q.key.every((k, i) => Number(answer[i]) === k);
    }
    if (q.type === 'pic') {
      const x = Number(answer && answer.x), y = Number(answer && answer.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      const t = q.target;
      return x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h;
    }
    return false;
  }

  // Parse the draw rows: [{category, difficulty: 'easy'|'medium'|'hard', count}]. Every row needs a difficulty,
  // so every player gets the same mix of levels.
  function validateDraw(draw) {
    if (!Array.isArray(draw) || !draw.length) return { error: 'Add at least one row to draw from.' };
    const out = [];
    for (const d of draw) {
      const category = str(d && d.category, 40);
      const difficulty = d && LEVELS.includes(d.difficulty) ? d.difficulty : 'any'; // 'any' = every difficulty
      const count = clampInt(d && d.count, 1, MAX_DRAW, 0);
      if (!count) return { error: 'Each row needs a number of questions.' };
      if (!category && difficulty === 'any') return { error: 'Each row needs a category, a difficulty, or both.' };
      if (out.some((x) => x.category.toLowerCase() === category.toLowerCase() && x.difficulty === difficulty)) return { error: `"${category || 'Any category'}" (${difficulty}) is listed twice.` };
      out.push({ category, difficulty, count });
    }
    const total = out.reduce((n, x) => n + x.count, 0);
    if (total > MAX_DRAW) return { error: `A test can have at most ${MAX_DRAW} questions.` };
    return { draw: out, total };
  }

  const poolFor = (bank, d) => bank.filter((q) => (!d.category || String(q.category || '').toLowerCase() === d.category.toLowerCase()) && (!d.difficulty || d.difficulty === 'any' || q.difficulty === d.difficulty));
  // A test's questions: from its quiz (Knowledge Tests made from a quiz), or from its old question bank.
  async function testPool(store, t) {
    if (t.quizId) {
      const qz = await store.get('quiz:' + t.quizId);
      if (!qz) return [];
      const { quiz } = normalizeQuiz(qz);
      // Written answers are included (Claude marks them). Each question keeps its own time; timingOf() decides.
      return quiz.questions.map((q, i) => { const { points, ...rest } = q; return { ...rest, id: q.id || 'q' + i }; });
    }
    return bankQuestions(store, t.owner, t.bankId);
  }
  // How a test picks questions for each person: 'all' (every question, in a shuffled order), 'random' (count at
  // random), or 'mix' (rows of category and difficulty). Tests made before this keep their rows ('mix').
  const pickOf = (t) => (t.pick === 'all' || t.pick === 'random' ? t.pick : 'mix');
  // Time per question: 'quiz' (each question's own time), 'same' (t.seconds for every question) or 'none'.
  // Tests made before this have one time for every question (or none when seconds is 0).
  const timingOf = (t) => (t.timing === 'quiz' || t.timing === 'none' || t.timing === 'same' ? t.timing : (t.seconds === 0 ? 'none' : 'same'));
  function pickQuestions(t, pool) {
    const k = pickOf(t);
    if (k === 'all') return pool.length ? { picked: t.keepOrder ? pool.slice() : shuffle(pool.slice()) } : { error: 'This test has no questions yet.' };
    if (k === 'random') {
      if (pool.length < t.count) return { error: `This test needs ${t.count} questions; the quiz has ${pool.length}.` };
      return { picked: shuffle(pool.slice()).slice(0, t.count) };
    }
    const picked = [];
    const used = new Set();
    for (const d of t.draw || []) {
      const rowPool = shuffle(poolFor(pool, d).filter((q) => !used.has(q.id)));
      if (rowPool.length < d.count) return { error: `Not enough questions for "${d.category || 'any category'}" (${d.difficulty || 'any'}) yet.` };
      for (const q of rowPool.slice(0, d.count)) { used.add(q.id); picked.push(q); }
    }
    return { picked: shuffle(picked) };
  }

  // Prepare a question for one attempt: a match question gets its own shuffled right column.
  function prepare(q) {
    const copy = { ...q };
    if (q.type === 'match') {
      copy.order = shuffle(q.pairs.map((_, i) => i));
      const pos = new Array(q.pairs.length);
      copy.order.forEach((pairIndex, k) => { pos[pairIndex] = k; });
      copy.key = pos; // for left item i, the right column position that is correct
    }
    return copy;
  }

  // Move the attempt past any question whose time has run out (no answer).
  // Each question has its own time (quiz questions have one; bank questions use the test's time).
  // A test with no time limit (seconds 0): each question waits until it is answered. Its deadline is set a year
  // ahead, so it never runs out but every "question is open" check still works.
  const secsFor = (att, i) => (att.untimed ? 0 : (att.questions[i] && att.questions[i].time) || att.seconds);
  const UNTIMED_MS = 365 * 24 * 3600 * 1000;
  // Total time (optional): att.clock = { ms, used, runStart }. It runs while a question is open and stops while a
  // self assessment shows the answer (runStart null). Time left = ms - used - (running ? now - runStart : 0).
  const newClock = (minutes, now) => (minutes > 0 ? { ms: minutes * 60000, used: 0, runStart: now } : null);
  const clockEnd = (att) => (att.clock && att.clock.runStart ? att.clock.runStart + att.clock.ms - att.clock.used : Infinity);
  const clockLeft = (att, now) => (!att.clock ? null : Math.max(0, att.clock.ms - att.clock.used - (att.clock.runStart ? now - att.clock.runStart : 0)));
  function clockPause(att, now) { const c = att.clock; if (c && c.runStart) { c.used = Math.min(c.ms, c.used + (now - c.runStart)); c.runStart = null; } }
  function clockResume(att, now) { const c = att.clock; if (c && !c.runStart) c.runStart = now; }
  // A question's deadline: its own time (or none), but never after the total time runs out.
  const nextDeadline = (att, from) => Math.min(from + (att.untimed ? UNTIMED_MS : secsFor(att, att.index) * 1000), clockEnd(att));

  // Move the attempt past any question whose time has run out (no answer). A paused attempt (reveal, waiting for Next) has no deadline.
  // When the total time runs out, every question left counts as no answer and the attempt finishes.
  // Time a finished attempt took: the total clock's time when it has one (it stops while answers are shown), else start to finish.
  const timeUsed = (a) => (!a.done ? null : a.clock ? a.clock.used : Math.max(0, (a.finishedAt || a.startedAt) - a.startedAt));
  function timeUp(att, now) {
    const end = Math.min(now, clockEnd(att));
    while (att.index < att.questions.length) { att.answers.push({ id: att.questions[att.index].id, answer: null, correct: false }); att.index++; }
    att.done = true; att.finishedAt = end; att.timedOut = true;
    att.clock.used = att.clock.ms; att.clock.runStart = null; att.deadline = null;
  }
  function advance(att, now) {
    // Questions whose own time ran out first, in order. A deadline that equals the end of the total time is left for
    // the total-time check below, so "ran out of time" is only reported when the total time really ended it.
    while (!att.done && att.deadline && now > att.deadline + GRACE_MS) {
      if (att.clock && att.clock.runStart && att.deadline >= clockEnd(att)) break;
      att.answers.push({ id: att.questions[att.index].id, answer: null, correct: false });
      att.index++;
      if (att.index >= att.questions.length) { att.done = true; att.finishedAt = att.deadline; }
      else att.deadline = nextDeadline(att, att.deadline);
    }
    if (!att.done && att.clock && att.clock.runStart && now > clockEnd(att) + GRACE_MS) timeUp(att, now);
    if (att.done) clockPause(att, att.finishedAt || now);
    return att;
  }

  // ---- written answers (Self Assessment): marked by Claude in the background
  // The score: 1 per right answer, and for a written answer its share (marks got / marks possible), to one decimal.
  function scoreOf(att) {
    const n = att.answers.reduce((t, a) => t + (!a ? 0 : typeof a.points === 'number' ? a.points : a.correct ? 1 : 0), 0);
    return Math.round(n * 10) / 10;
  }
  // One change at a time per attempt: marking finishes in the background while the person answers the next question,
  // so every read-change-save of an attempt waits its turn and nothing is overwritten.
  const locks = new Map();
  function locked(id, fn) {
    const prev = locks.get(id) || Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => {});
    locks.set(id, tail);
    tail.then(() => { if (locks.get(id) === tail) locks.delete(id); });
    return run;
  }
  // A finished attempt waiting for the review panel: tell the panel once (h.onReviewWaiting, set by the hub).
  function reviewWaiting(store, att) {
    if (!att || !att.done || att.review !== 'pending' || att.panelTold || !h.onReviewWaiting) return;
    locked(att.id, async () => {
      const a = await store.get(ATT(att.id));
      if (!a || a.panelTold) return;
      a.panelTold = Date.now();
      await store.put(ATT(a.id), a);
      h.onReviewWaiting(a).catch((e) => console.error('[review]', e.message));
    });
  }
  const pendingMarks = (att) => att.answers.filter((a) => a && a.mark && a.mark.status === 'marking').length;
  // Save a finished mark on the attempt (and the score).
  async function saveMark(store, id, i, mark) {
    return locked(id, async () => {
      const att = await store.get(ATT(id));
      const a = att && att.answers[i];
      if (!a || (a.mark && a.mark.status === 'host')) return att; // the host has already marked it by hand
      a.mark = mark;
      a.points = share(mark);
      a.correct = isRight(mark);
      att.score = scoreOf(att);
      await store.put(ATT(id), att);
      return att;
    });
  }
  const marking = new Map(); // `${attemptId}:${i}` -> promise of the mark
  function startMarking(env, store, att, i) {
    const key = `${att.id}:${i}`;
    if (marking.has(key)) return marking.get(key);
    const q = att.questions[i];
    const text = att.answers[i] && att.answers[i].answer;
    const job = markAnswer(env, store, q, text).then((mark) => saveMark(store, att.id, i, mark).then(() => mark)).finally(() => marking.delete(key));
    marking.set(key, job);
    return job;
  }
  // "Mark again": the system marks one written answer again (with today's rules). An answer a person has marked by hand
  // keeps that person's marks; the new marking is kept beside it as the system's suggestion.
  async function remark(env, store, id, i) {
    const att = await store.get(ATT(id));
    const q = att && att.questions[i], a = att && att.answers[i];
    if (!q || q.type !== 'essay' || !a) return { error: 'That written answer was not found.' };
    const mark = await markAnswer(env, store, q, a.answer);
    if (mark.status !== 'marked') return { error: mark.error ? `The system could not mark it just now (${mark.error}).` : 'The system could not mark it just now.' };
    return locked(id, async () => {
      const now = await store.get(ATT(id));
      const x = now.answers[i];
      if (x.mark && x.mark.status === 'host') x.mark.system = { got: mark.got, max: mark.max, percent: mark.percent, comment: mark.comment, ...(mark.unsure ? { unsure: true } : {}) };
      else { x.mark = mark; x.points = share(mark); x.correct = isRight(mark); now.score = scoreOf(now); }
      await store.put(ATT(id), now);
      return { att: now };
    });
  }
  // After a restart, answers that were being marked are marked again.
  function resumeMarking(env, store, att) {
    att.answers.forEach((a, i) => { if (a && a.mark && a.mark.status === 'marking' && !marking.has(`${att.id}:${i}`)) startMarking(env, store, att, i); });
  }
  // What the person sees about a written answer: the percentage, the points and the teacher-style comment.
  const pctOf = (m) => (typeof m.percent === 'number' ? m.percent : percentOf(m.got, m.max));
  const essayFeedback = (q, mark) => ({
    essay: true, modelAnswer: q.modelAnswer || '', rationale: q.rationale || '',
    ...(mark ? { mark: { status: mark.status, got: mark.got, max: mark.max, percent: pctOf(mark), comment: mark.comment || '' } } : { pending: true }),
  });

  function view(att) {
    const total = att.questions.length;
    const now = Date.now();
    if (att.done && att.review === 'pending') return { title: att.title, done: true, review: 'pending', total, answered: att.answers.filter((a) => a && a.answer !== null && a.answer !== undefined).length, timedOut: !!att.timedOut, now: Date.now() };
    if (att.done) return { title: att.title, done: true, score: att.score, marking: pendingMarks(att), total, answered: att.answers.filter((a) => a && a.answer !== null && a.answer !== undefined).length, timedOut: !!att.timedOut, now };
    return {
      title: att.title, done: false, index: att.index, total, seconds: secsFor(att, att.index),
      deadline: att.deadline || null, reviewUntil: att.deadline ? null : att.reviewUntil || null, now, question: publicQuestion(att.questions[att.index]),
      clock: att.clock ? { ms: att.clock.ms, left: clockLeft(att, now), running: !!att.clock.runStart } : null,
    };
  }

  // When a test can be started: 'open', 'before' its start time, 'after' its end time, or 'closed' by the host.
  function windowState(t, now = Date.now()) {
    if (!t.open) return 'closed';
    if (t.opensAt && now < t.opensAt) return 'before';
    if (t.closesAt && now > t.closesAt) return 'after';
    return 'open';
  }

  // ---------------------------------------------------------------- feedback PDF
  // Answers as text, for the PDF. The stored question is used, so match and picture answers can be read back.
  const pct = (n) => Math.round(n * 100);
  function answerText(q, ans) {
    if (q.type === 'essay') return String(ans && ans.answer || '');
    const a = ans ? ans.answer : null;
    if (a === null || a === undefined) return '(no answer)';
    if (q.type === 'tf') return tfLabelsOf(q)[a ? 0 : 1];
    if (q.type === 'mcq') return (Array.isArray(a) ? a : [a]).map((i) => (q.options || [])[Number(i)]).filter((x) => x != null).join(', ') || '(no answer)';
    if (q.type === 'text') return String(a);
    if (q.type === 'match') {
      return q.pairs.map((p, i) => {
        const pos = Array.isArray(a) ? a[i] : undefined;
        const right = pos === undefined ? '(none)' : (q.pairs[q.order[Number(pos)]] || {}).right;
        return `${p.left} -> ${right || '(none)'}`;
      }).join('\n');
    }
    if (q.type === 'pic') return ans.correct ? 'Tapped inside the right area' : 'Tapped outside the right area';
    return '(no answer)';
  }
  function correctText(q) {
    if (q.type === 'essay') return String(q.modelAnswer || q.rationale || (q.keyPoints || []).map((k) => k.text).join('; ') || '');
    if (q.type === 'tf') return tfLabelsOf(q)[q.correct ? 0 : 1];
    if (q.type === 'mcq') return q.correct.map((i) => q.options[i]).join(', ');
    if (q.type === 'text') return q.open ? '(any answer)' : q.accepted.join(' / ');
    if (q.type === 'match') return q.pairs.map((p) => `${p.left} -> ${p.right}`).join('\n');
    if (q.type === 'pic') return 'The highlighted area on the picture';
    return '';
  }
  // Greedy word wrap for the PDF's Helvetica text.
  function wrapText(text, max) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (let word of para.split(' ')) {
        while (word.length > max) {
          if (line) { out.push(line); line = ''; }
          out.push(word.slice(0, max));
          word = word.slice(max);
        }
        if (!line) line = word;
        else if ((line + ' ' + word).length <= max) line += ' ' + word;
        else { out.push(line); line = word; }
      }
      out.push(line);
    }
    return out;
  }
  // A small one-column PDF written by hand (standard fonts, ASCII text only, no images).
  // The feedback report: the same layout as the player's report for a live or practice quiz (Novintix Quiz header,
  // question-by-question table, the answer in green or red, the explanation for a wrong answer). Save as PDF from the browser.
  // Each question with the person's answer, the correct answer, right/wrong and the explanation.
  // What the system suggested for a written answer (kept when a person re-marks it), for reviewers.
  function sysSuggestion(mark) {
    const s = mark.status === 'marked' ? mark : mark.system;
    return s ? { got: s.got, max: s.max, percent: pctOf(s), comment: s.comment || '', unsure: !!s.unsure } : null;
  }
  function reportRows(att) {
    return att.questions.map((q, i) => {
      const ans = att.answers[i];
      const essay = q.type === 'essay' && ans && ans.mark;
      const status = !ans || ans.answer === null || ans.answer === undefined || ans.answer === '' ? 'No answer'
        : essay ? (ans.mark.status === 'marked' || ans.mark.status === 'host' ? `${pctOf(ans.mark)}% · ${ans.mark.got} of ${ans.mark.max} points` : ans.mark.status === 'marking' ? 'Being marked' : 'Awaiting host review')
        : ans.correct ? 'Right' : 'Wrong';
      return { n: i + 1, text: q.text, status, category: q.category || '',
        yours: status === 'No answer' ? '' : answerText(q, ans).replace(/ -> /g, ' → '), correct: correctText(q).replace(/ -> /g, ' → '),
        points: ans ? (typeof ans.points === 'number' ? ans.points : ans.correct ? 1 : 0) : 0, why: q.rationale || '',
        ...(essay ? { essay: { got: ans.mark.got, max: ans.mark.max, percent: pctOf(ans.mark), status: ans.mark.status, comment: ans.mark.comment || '', unsure: !!ans.mark.unsure, suggested: sysSuggestion(ans.mark) } } : {}) };
    });
  }
  function reportPage(att) {
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const total = att.questions.length;
    const right = scoreOf(att);
    const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
    const when = (ms) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const started = att.startedAt, ended = att.finishedAt || att.startedAt;
    const breakdown = (key, title, label) => {
      const byKey = new Map();
      att.questions.forEach((q, i) => {
        const r = byKey.get(q[key]) || { asked: 0, correct: 0 };
        const ans = att.answers[i];
        if (ans) { r.asked++; if (ans.correct) r.correct++; }
        byKey.set(q[key], r);
      });
      return `<h3 style="color:#033c59;margin:22px 0 8px">${title}</h3>
<table style="width:100%;border-collapse:collapse;font-size:14px">
<tr style="background:#eef3f6;text-align:left"><th style="padding:6px">${label}</th><th style="padding:6px;text-align:right">Right</th><th style="padding:6px;text-align:right">Asked</th><th style="padding:6px;text-align:right">%</th></tr>
${[...byKey.entries()].map(([k, r]) => `<tr style="border-top:1px solid #e1e7ec"><td style="padding:6px">${esc(key === 'difficulty' ? String(k).charAt(0).toUpperCase() + String(k).slice(1) : k)}</td><td style="padding:6px;text-align:right">${r.correct}</td><td style="padding:6px;text-align:right">${r.asked}</td><td style="padding:6px;text-align:right">${pct(r.correct, r.asked)}%</td></tr>`).join('')}
</table>`;
    };
    // A written answer: the percentage and points, and the teacher-style comment.
    const essayRows = (e) => `<tr><td></td><td colspan="4" style="padding:2px 6px 12px;font-size:14px">
<div style="border:1px solid #e1e7ec;border-radius:8px;padding:8px 10px;background:#fbfcfd">
${e.status === 'marked' || e.status === 'host' ? `<div style="margin:0 0 4px"><b>${e.percent}%</b> <span style="color:#6b7b86">· ${e.got} of ${e.max} points</span></div>` : ''}
${e.comment ? `<p style="margin:8px 0 0;color:#33424d"><b>Comment:</b> ${esc(e.comment)}</p>` : ''}
${e.status === 'failed' || e.status === 'off' ? '<p style="margin:8px 0 0;color:#b45309"><b>This answer is waiting for the host to mark it.</b></p>' : ''}
</div></td></tr>`;
    const rows = reportRows(att);
    const p100 = total ? Math.round((right / total) * 100) : 0;
    const kind = att.source === 'self' || att.quizId ? 'Self Assessment' : att.source === 'course' ? (att.ldKind === 'module' ? 'Module quiz' : 'Final test') : 'Knowledge Test';
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(att.title)} · Your results</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><link rel="stylesheet" href="/report.css"></head><body style="margin:0;background:#F4F7F9">
<div class="rp"><div class="rp-tools tools"><span class="hint">Choose "Save as PDF" in the print window.</span><button onclick="window.print()">Save as PDF / Print</button></div>
<div class="rp-sheet">
<div class="rp-band"><div class="rp-top"><span class="rp-k">${esc(kind)} · Your results</span><img src="/brand/novintix-logo.png" alt="Novintix"></div>
<h1>${esc(att.title)}</h1><p>${esc(att.name)} · ${esc(when(started))} to ${esc(new Date(ended).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }))} IST</p></div>
<div class="rp-body">
<div class="rp-hero"><div class="rp-ring" style="--p:${p100};--rp-c:${p100 >= 70 ? '#12B76A' : p100 >= 40 ? '#F5A302' : '#E5383B'}"><span>${p100}%</span></div>
<div><span class="rp-tag">${esc(kind)}</span><b class="big">You scored ${right} out of ${total}.</b><div class="rp-meta">Hi ${esc(att.name)}, here is how you did, question by question.</div></div></div>
${att.source === 'self' || (att.quizId && !att.questions.some((q) => q.category || q.difficulty)) ? '' : breakdown('category', 'By category', 'Category') + '\n' + breakdown('difficulty', 'By difficulty', 'Difficulty')}
${att.reviewComment ? `<div style="margin:14px 0;padding:12px 14px;border:1px solid #cfe0ea;border-radius:10px;background:#f6fafc"><b>From the review panel${att.reviewedByName ? ` (${esc(att.reviewedByName)})` : ''}:</b><p style="margin:6px 0 0;white-space:pre-line">${esc(att.reviewComment)}</p></div>` : ''}
<h3 style="color:#033c59;margin:22px 0 8px">Question by question</h3>
<table style="width:100%;border-collapse:collapse;font-size:14px">
<tr style="background:#eef3f6;text-align:left"><th style="padding:6px">#</th><th style="padding:6px">Question</th><th style="padding:6px">Your answer</th><th style="padding:6px">Correct answer</th><th style="padding:6px;text-align:right">Points</th></tr>
${rows.map((r) => `<tr style="border-top:1px solid #e1e7ec"><td style="padding:6px;vertical-align:top">${r.n}</td><td style="padding:6px;vertical-align:top">${esc(r.text)}</td><td style="padding:6px;vertical-align:top;white-space:pre-line;color:${r.status === 'Right' ? '#16a34a' : r.essay ? '#33424d' : '#b91c1c'}">${r.yours ? `<b>${esc(r.status)}:</b> ${esc(r.yours)}` : '<b>No answer</b>'}</td><td style="padding:6px;vertical-align:top;white-space:pre-line">${esc(r.correct)}</td><td style="padding:6px;vertical-align:top;text-align:right">${r.points}</td></tr>${r.essay ? essayRows(r.essay) : ''}${r.why ? `<tr><td></td><td colspan="4" style="padding:0 6px 10px;font-size:14px;white-space:pre-line;${r.status === 'Right' ? 'color:#33424d' : 'color:#b91c1c;font-weight:bold'}">${r.status === 'Right' ? '<b>Explanation:</b>' : 'Why:'} ${esc(r.why)}</td></tr>` : ''}`).join('')}
</table>
<p class="rp-foot">Novintix Quiz Platform · results for ${esc(att.name)}.</p>
</div></div></div></body></html>`;
  }

  // Check a test's settings (used when creating and when editing). `existing` is the test being edited, if any.
  async function testSettings(store, pool, b, existing) {
    const title = str(b.title, 120);
    if (!title) return { error: 'Give the test a title.' };
    const timing = ['quiz', 'same', 'none'].includes(b.timing) ? b.timing : (Number(b.seconds) === 0 ? 'none' : 'same');
    const seconds = timing === 'none' ? 0 : clampInt(b.seconds, 5, 240, 30); // used for 'same'
    const reveal = b.reveal === undefined ? (existing ? !!existing.reveal : true) : !!b.reveal; // the right answer after each question
    const keepOrder = !!b.keepOrder;
    // "After panel review": results wait until one of the reviewers (people or groups) approves them.
    const review = b.review === 'panel' ? 'panel' : '';
    const panel = [...new Set((Array.isArray(b.panel) ? b.panel : []).map((x) => str(x, 120).trim().toLowerCase()).filter(Boolean))].slice(0, 200);
    if (review && !panel.length) return { error: 'Choose at least one reviewer for the panel.' };
    // Optional: a reviewer (person or group) for each written question, keyed by the question's id. Questions with none
    // go to the panel. Ids that are not in this quiz are dropped.
    const sme = {}, smeText = {};
    if (review) {
      const src = b.sme === undefined ? (existing && existing.sme) : b.sme;
      const essayIds = new Set(pool.map((q) => q.id));
      if (src && typeof src === 'object') for (const [k, v] of Object.entries(src)) {
        if (!essayIds.has(k) || !Array.isArray(v)) continue;
        const list = [...new Set(v.map((x) => str(x, 120).trim().toLowerCase()).filter(Boolean))].slice(0, 20);
        if (list.length) sme[k] = list;
      }
      // Also by the question's wording: attempts taken before the quiz's questions had stable ids still match.
      for (const q of pool) if (sme[q.id]) smeText[normText(String(q.text || '')).trim().slice(0, 300)] = sme[q.id];
      // Keep the quiz's question ids from changing between loads (old quizzes without ids).
      const qid = (existing && existing.quizId) || (b.quizId ? str(b.quizId, 60) : '');
      if (qid && Object.keys(sme).length) {
        const qz = await store.get('quiz:' + qid);
        if (qz && Array.isArray(qz.questions) && qz.questions.some((x) => !x.id)) {
          const { quiz } = normalizeQuiz(qz);
          if (quiz.questions.length === qz.questions.length) await store.put('quiz:' + qz.id, { ...qz, questions: qz.questions.map((x, i) => (x.id ? x : { ...x, id: quiz.questions[i].id })) });
        }
      }
    }
    const totalMinutes = Number(b.totalMinutes) > 0 ? clampInt(b.totalMinutes, 1, 600, 20) : 0; // 0 = no total time
    const pick = b.pick === 'all' || b.pick === 'random' ? b.pick : 'mix';
    let draw = [], total = 0, count = 0;
    if (pick === 'all') {
      total = pool.length;
      if (!total) return { error: 'Add questions to the quiz first.' };
    } else if (pick === 'random') {
      count = clampInt(b.count, 1, MAX_DRAW, 0);
      if (!count) return { error: 'How many questions should each person get?' };
      if (pool.length < count) return { error: `The quiz has ${pool.length} question${pool.length === 1 ? '' : 's'} for a test; pick ${pool.length} or fewer.` };
      total = count;
    } else {
      const v = validateDraw(b.draw);
      if (v.error) return { error: v.error };
      const short = v.draw.filter((d) => poolFor(pool, d).length < d.count);
      if (short.length) return { error: 'Not enough questions for: ' + short.map((d) => `${d.category || 'any category'} (${d.difficulty}) need ${d.count}, have ${poolFor(pool, d).length}`).join('; ') };
      draw = v.draw; total = v.total;
    }
    const opensAt = b.opensAt ? Number(b.opensAt) : null;
    const closesAt = b.closesAt ? Number(b.closesAt) : null;
    if ((opensAt !== null && !Number.isFinite(opensAt)) || (closesAt !== null && !Number.isFinite(closesAt))) return { error: 'Pick a valid start and end time.' };
    if (opensAt && closesAt && closesAt <= opensAt) return { error: 'The end time must be after the start time.' };
    const endChanged = !existing || existing.closesAt !== closesAt;
    if (closesAt && endChanged && closesAt <= Date.now()) return { error: 'The end time has already passed.' };
    const groupIds = [...new Set((Array.isArray(b.groupIds) ? b.groupIds : []).map((x) => str(x, 60)).filter(Boolean))].slice(0, 20);
    for (const gid of groupIds) if (!(await store.get('group:' + gid))) return { error: 'One of the chosen groups no longer exists. Pick again.' };
    return { settings: { title, seconds, timing, reveal: review ? false : reveal, review, panel: review ? panel : [], sme, smeText, keepOrder: pick === 'all' && keepOrder, totalMinutes, pick, count, draw, total, groupIds, opensAt, closesAt } };
  }

  async function publicRoute({ store, request, url, p, m, body, domain, env }) {
    let mm;
    const emailFormat = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const emailOk = (email) => emailFormat(email) && (!domain || email.endsWith('@' + domain));
    const emailError = () => (domain ? `Enter your work email, ending in @${domain}.` : 'Enter a valid email address.');
    // The emails in a test's groups, or null when the test is open to everyone with a work email.
    async function listedFor(t) {
      const gids = t.groupIds || [];
      if (!gids.length) return null;
      const allowed = new Set();
      for (const id of gids) {
        const gr = await store.get('group:' + id);
        if (gr) for (const e of gr.emails || []) allowed.add(String(e.email).toLowerCase());
      }
      return allowed;
    }
    // A work email always passes the domain rule. Any other email (an interview candidate's, say) passes only
    // when the host listed it in one of this test's groups beforehand.
    const emailAllowed = (email, listed) => emailFormat(email) && (emailOk(email) || !!(listed && listed.has(email)));

    if ((mm = p.match(/^\/api\/qbank\/t\/([\w-]+)$/)) && m === 'GET') {
      const t = await resolveTest(store, mm[1]);
      if (!t) return json({ error: 'Test not found' }, 404);
      const st = windowState(t);
      // The question types the test can draw, so the lobby can show how to answer each one. Types only, never answers.
      const bank = await testPool(store, t);
      const types = [...new Set((pickOf(t) === 'mix' ? (t.draw || []).flatMap((d) => poolFor(bank, d)) : bank).map((q) => q.type))];
      return json({ title: t.title, seconds: timingOf(t) === 'none' ? 0 : timingOf(t) === 'quiz' ? null : t.seconds, reveal: !!t.reveal, selfAssessment: !!t.quizId, totalMinutes: t.totalMinutes || 0, questions: pickOf(t) === 'all' ? bank.length : t.total, open: st === 'open', status: st, types,
        opensAt: t.opensAt || null, closesAt: t.closesAt || null, restricted: (t.groupIds || []).length > 0 });
    }
    if ((mm = p.match(/^\/api\/qbank\/t\/([\w-]+)\/start$/)) && m === 'POST') {
      const t = await resolveTest(store, mm[1]);
      if (!t) return json({ error: 'Test not found' }, 404);
      const st = windowState(t);
      if (st === 'closed') return json({ error: 'This test is closed.', status: st }, 403);
      if (st === 'before') return json({ error: 'This test has not opened yet.', status: st, opensAt: t.opensAt }, 403);
      if (st === 'after') return json({ error: 'This test has ended.', status: st, closesAt: t.closesAt }, 403);
      const b = await body();
      const name = str(b.name, 40).replace(/\s+/g, ' ');
      const email = str(b.email, 120).toLowerCase();
      if (!name) return json({ error: 'Enter your name.' }, 400);
      const listed = await listedFor(t);
      if (!emailAllowed(email, listed)) return json({ error: emailError() }, 400);
      if (listed && !listed.has(email)) return json({ error: 'This test is only for the people the host has listed. Use the email the host has on the list.' }, 403);
      // A second start is allowed only with an approved retake.
      let retake = null;
      if (await store.get(USED(t.id, email))) {
        const rid = await store.get(RETAKE_OF(t.id, email));
        const rq = rid ? await store.get(RETAKE(rid)) : null;
        if (!rq || rq.status !== 'approved') {
          return json({ error: 'You have already taken this test. Each email can take it once.', canRequestRetake: !rq || rq.status !== 'pending',
            retakeStatus: rq ? rq.status : null }, 409);
        }
        retake = rq;
      }
      const got = pickQuestions(t, await testPool(store, t));
      if (got.error) return json({ error: got.error }, 409);
      const picked = got.picked;
      if (retake) {
        retake.status = 'used';
        retake.usedAt = Date.now();
        await store.put(RETAKE(retake.id), retake);
        await store.delete(RETAKE_OF(t.id, email));
      }
      const now = Date.now();
      const timing = timingOf(t);
      const att = {
        id: randHex(16), testId: t.id, owner: t.owner, title: t.title, name, email, ...(t.quizId ? { quizId: t.quizId } : {}),
        reveal: !!t.reveal, // the right answer after each question (the next timer starts on Next)
        ...(t.review === 'panel' ? { review: 'pending' } : {}), // the result waits for the review panel
        seconds: timing === 'same' ? t.seconds : 30, untimed: timing === 'none',
        questions: picked.map((q) => prepare(timing === 'quiz' ? q : (({ time, ...rest }) => rest)(q))), answers: [], index: 0, score: 0, done: false,
        startedAt: now, clock: newClock(t.totalMinutes || 0, now),
      };
      att.deadline = nextDeadline(att, now);
      await store.put(ATT(att.id), att);
      await store.put(USED(t.id, email), { attemptId: att.id, at: now });
      return json({ attemptId: att.id });
    }
    // Whether a retake is open for this email: the player's finished screen uses it to show or hide the request button.
    if ((mm = p.match(/^\/api\/qbank\/t\/([\w-]+)\/retake-status$/)) && m === 'GET') {
      const t = await resolveTest(store, mm[1]);
      if (!t) return json({ error: 'Test not found' }, 404);
      const email = str(url.searchParams.get('email'), 120).toLowerCase();
      if (!email) return json({ allowed: false, pending: false, status: null });
      const used = await store.get(USED(t.id, email));
      const oldId = await store.get(RETAKE_OF(t.id, email));
      const rq = oldId ? await store.get(RETAKE(oldId)) : null;
      const status = rq ? rq.status : null;
      return json({ allowed: !used || status === 'approved', pending: status === 'pending', status });
    }
    if ((mm = p.match(/^\/api\/qbank\/t\/([\w-]+)\/retake$/)) && m === 'POST') {
      const t = await resolveTest(store, mm[1]);
      if (!t) return json({ error: 'Test not found' }, 404);
      const b = await body();
      const email = str(b.email, 120).toLowerCase();
      if (!emailAllowed(email, await listedFor(t))) return json({ error: emailError() }, 400);
      if (!(await store.get(USED(t.id, email)))) return json({ error: 'No attempt was found for this email on this test.' }, 404);
      const oldId = await store.get(RETAKE_OF(t.id, email));
      const old = oldId ? await store.get(RETAKE(oldId)) : null;
      if (old && old.status === 'pending') return json({ error: 'Your retake request is with the host.', status: 'pending' }, 409);
      if (old && old.status === 'approved') return json({ error: 'Your retake is approved. Start the test again.', status: 'approved' }, 409);
      const rq = { id: randHex(4), testId: t.id, owner: t.owner, title: t.title, email, name: str(b.name, 40), status: 'pending', at: Date.now() };
      await store.put(RETAKE(rq.id), rq);
      await store.put(RETAKE_OF(t.id, email), rq.id);
      return json({ ok: true, status: 'pending' });
    }
    if ((mm = p.match(/^\/api\/qbank\/a\/([a-f0-9]{32})$/)) && m === 'GET') {
      const id = mm[1];
      const att = await locked(id, async () => {
        const a = await store.get(ATT(id));
        if (!a) return null;
        advance(a, Date.now());
        a.score = scoreOf(a);
        await store.put(ATT(a.id), a);
        return a;
      });
      if (!att) return json({ error: 'Attempt not found' }, 404);
      resumeMarking(env, store, att);
      reviewWaiting(store, att);
      return json(view(att));
    }
    if ((mm = p.match(/^\/api\/qbank\/a\/([a-f0-9]{32})\/answer$/)) && m === 'POST') {
      const id = mm[1];
      const b = await body();
      let essayAt = -1;
      const out = await locked(id, async () => {
        const att = await store.get(ATT(id));
        if (!att) return null;
        const now = Date.now();
        advance(att, now);
        let feedback = null;
        if (!att.done && att.deadline) {
          const q = att.questions[att.index];
          let answer = b.answer === undefined ? null : b.answer;
          if (q.type === 'essay') {
            // A written answer: kept as typed (cut at a little over its word limit) and marked in the background.
            const words = String(answer || '').trim().split(/\s+/).filter(Boolean);
            const limit = Math.ceil((q.maxWords || 300) * 1.1);
            answer = (words.length > limit ? words.slice(0, limit).join(' ') : String(answer || '').trim()).slice(0, 8000);
            att.answers.push({ id: q.id, answer, correct: false, points: 0, mark: { status: answer ? 'marking' : 'empty', at: now } });
            if (answer) essayAt = att.answers.length - 1;
            else feedback = essayFeedback(q, { status: 'empty', got: 0, max: essayMax(q), percent: 0, comment: '' });
          } else {
            const correct = isCorrect(q, answer);
            att.answers.push({ id: q.id, answer, correct });
          }
          att.score = scoreOf(att);
          // Self assessment shows the answer first. The next question's timer starts when the player presses Next.
          if (att.reveal && q.type !== 'essay') {
            const correct = att.answers[att.answers.length - 1].correct;
            feedback = { correct, correctText: correctText(q).replace(/ -> /g, ' → '), rationale: q.rationale || '' };
            // A picture question shows the picture with the right area highlighted and where the player tapped.
            if (q.type === 'pic') Object.assign(feedback, { image: q.image, aspect: q.aspect, target: q.target, tapped: answer && typeof answer === 'object' ? { x: answer.x, y: answer.y } : null });
            // A matching question: each pair on its own row, with what the player matched and whether it was right.
            if (q.type === 'match') feedback.pairs = q.pairs.map((p, i) => {
              const pos = Array.isArray(answer) ? Number(answer[i]) : NaN;
              const mine = Number.isInteger(pos) && pos >= 0 ? q.pairs[q.order[pos]] : null;
              return { left: p.left || '', leftImage: p.leftImage || '', right: p.right || '', rightImage: p.rightImage || '', yours: mine ? mine.right || (mine.rightImage ? '[picture]' : '') : '', ok: pos === q.key[i] };
            });
          }
          att.index++;
          if (att.index >= att.questions.length) { att.done = true; att.finishedAt = now; }
          else if (att.reveal) {
            // The total clock stops while the answer is shown. After REVIEW_MS of reading (counted from when the marks are
            // shown: for a written answer, once it is marked), the next question's time starts even before Next.
            att.deadline = null; clockPause(att, now);
            att.reviewUntil = q.type === 'essay' && essayAt >= 0 ? null : now + REVIEW_MS;
          }
          else att.deadline = nextDeadline(att, now);
          // The answer came in as the total time ran out: the rest count as not answered.
          if (!att.done && att.clock && att.clock.runStart && now >= clockEnd(att)) timeUp(att, now);
          if (att.done) clockPause(att, now);
        }
        await store.put(ATT(att.id), att);
        return { att, feedback };
      });
      if (!out) return json({ error: 'Attempt not found' }, 404);
      let { att, feedback } = out;
      reviewWaiting(store, att);
      if (essayAt >= 0) {
        const q = att.questions[essayAt];
        const job = startMarking(env, store, att, essayAt);
        if (att.reveal) {
          // Showing the answer after each question: wait up to 12 seconds for the marks (every timer is paused), then
          // the review time starts. If marking takes longer, the marks follow on the results.
          const mark = await Promise.race([job, new Promise((r) => setTimeout(() => r(null), 12000))]);
          feedback = essayFeedback(q, mark);
          att = await locked(id, async () => {
            const a = await store.get(ATT(id));
            if (a && !a.done && !a.deadline && !a.reviewUntil) { a.reviewUntil = Date.now() + REVIEW_MS; await store.put(ATT(id), a); }
            return a || att;
          });
        }
        // Answers shown at the end: no waiting. It is marked in the background while the next question runs.
      }
      return json({ ...view(att), feedback });
    }
    // The player left the test window while a question was open. Counted for the host; it does not change the score.
    if ((mm = p.match(/^\/api\/qbank\/a\/([a-f0-9]{32})\/away$/)) && m === 'POST') {
      const b0 = await body().catch(() => ({}));
      return locked(mm[1], async () => {
      const att = await store.get(ATT(mm[1]));
      if (!att) return json({ error: 'Attempt not found' }, 404);
      advance(att, Date.now());
      if (!att.done && att.deadline) {
        att.away = (att.away || 0) + 1;
        if (b0 && b0.reason === 'panel') att.panel = (att.panel || 0) + 1; // a browser side panel was open
        att.awayQs = att.awayQs || [];
        if (!att.awayQs.includes(att.index)) att.awayQs.push(att.index);
      }
      await store.put(ATT(att.id), att);
      return json({ ok: true });
      });
    }
    // Self assessment: the player has read the answer and presses Next, so the next question's timer starts now.
    if ((mm = p.match(/^\/api\/qbank\/a\/([a-f0-9]{32})\/next$/)) && m === 'POST') {
      return locked(mm[1], async () => {
        const att = await store.get(ATT(mm[1]));
        if (!att) return json({ error: 'Attempt not found' }, 404);
        const now = Date.now();
        if (!att.done && !att.deadline) {
          // Read past the free review time: the next question's time (and the total clock) started when it ended.
          const from = att.reviewUntil && now > att.reviewUntil ? att.reviewUntil : now;
          clockResume(att, now);
          if (att.clock && att.clock.runStart) att.clock.runStart = from;
          att.deadline = nextDeadline(att, from);
          att.reviewUntil = null;
          advance(att, now); // its time may already be up
          att.score = scoreOf(att);
          await store.put(ATT(att.id), att);
        }
        return json(view(att));
      });
    }
    if ((mm = p.match(/^\/api\/qbank\/a\/([a-f0-9]{32})\/report$/)) && m === 'GET') {
      const att = await store.get(ATT(mm[1]));
      if (!att) return json({ error: 'Attempt not found' }, 404);
      advance(att, Date.now());
      if (!att.done) return json({ error: 'Finish the test first, then open your report.' }, 409);
      await store.put(ATT(att.id), att);
      if (att.review === 'pending') {
        const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(att.title)} · Waiting for review</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><link rel="stylesheet" href="/report.css"></head><body style="margin:0"><div class="rp"><div class="rp-sheet"><div class="rp-band"><div class="rp-top"><span class="rp-k">Self Assessment</span><img src="/brand/novintix-logo.png" alt="Novintix"></div><h1>${esc(att.title)}</h1></div><div class="rp-body"><p style="font-size:1.1rem"><b>Your answers are with the review panel.</b></p><p>Your result and report will be here once a reviewer has checked them. You will also find it in My results.</p></div></div></div></body></html>`,
          { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
      }
      return new Response(reportPage(att), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    return null;
  }

  async function hostRoute({ store, me, request, url, p, m, body, hostIds, share }) {
    let mm;
    const isAdmin = me.role === 'admin';
    // The L&D lead manages every L&D coordinator's (and lead's) banks, tests and results like their own.
    const ldOwners = new Map();
    const isLdOwner = async (owner) => {
      if (me.role !== 'ldlead') return false;
      if (!ldOwners.has(owner)) { const u = await store.get('user:' + owner); ldOwners.set(owner, !!u && (u.role === 'ld' || u.role === 'ldlead')); }
      return ldOwners.get(owner);
    };
    // A bank is named by its id for your own banks, and by "<owner>:<id>" for someone else's.
    const parseRef = (ref) => { const s = String(ref || MAIN); const i = s.indexOf(':'); return i < 0 ? { owner: me.id, id: s } : { owner: s.slice(0, i), id: s.slice(i + 1) || MAIN }; };
    const refOf = (owner, id) => (owner === me.id ? (id || MAIN) : `${owner}:${id || MAIN}`);
    // Who can do what with a bank: 'edit' for its owner and the admin; 'use' for hosts it is assigned to
    // (run its Knowledge Test, change the test settings, see results); nothing for anyone else.
    async function bankAccess(ref) {
      const { owner, id } = parseRef(ref);
      if (!/^[a-z0-9][a-z0-9._-]{0,29}$/.test(owner)) return null;
      const banks = await bankList(store, owner);
      const bk = banks.find((b) => b.id === id);
      if (!bk) return null;
      const level = isAdmin || owner === me.id || (await isLdOwner(owner)) ? 'edit' : isShared(bk.assignedTo, me) ? 'use' : null;
      return level ? { owner, id: bk.id, bk, banks, level } : null;
    }
    // A quiz's Knowledge Test: 'edit' for the quiz owner, the admin (and the L&D lead for L&D quizzes); 'use' for
    // people the quiz is shared with.
    async function quizAccess(quizId) {
      const qz = quizId ? await store.get('quiz:' + quizId) : null;
      if (!qz) return null;
      const level = isAdmin || qz.owner === me.id || (await isLdOwner(qz.owner)) ? 'edit' : isShared(qz.assignedTo, me) ? 'use' : null;
      return level ? { owner: qz.owner, quiz: qz, level } : null;
    }
    const testAccess = (t) => (!t ? null : t.quizId ? quizAccess(t.quizId) : bankAccess(`${t.owner}:${t.bankId || MAIN}`));
    const notFound = () => json({ error: 'Not found' }, 404);
    const editOnly = () => json({ error: 'Only the bank owner or the admin can do that. Ask them if something needs changing.' }, 403);
    const allTests = async () => [...(await store.list({ prefix: 'qb:test:' })).values()];
    const shape = (t) => ({ ...t, bankId: t.quizId ? null : refOf(t.owner, t.bankId), pick: pickOf(t), timing: timingOf(t), reveal: !!t.reveal });
    const routeRef = (s) => { try { return decodeURIComponent(s); } catch { return ''; } };

    // ---- topic banks: your own, plus banks assigned to you; the admin sees every host's banks.
    if (p === '/api/qbank/banks' && m === 'GET') {
      const owners = new Set([me.id]);
      for (const k of (await store.list({ prefix: 'qb:banks:' })).keys()) owners.add(k.slice('qb:banks:'.length));
      if (isAdmin || me.role === 'ldlead') for (const k of (await store.list({ prefix: 'qb:bank:' })).keys()) owners.add(k.slice('qb:bank:'.length).split(':')[0]);
      const tests = await allTests();
      const out = [];
      for (const owner of owners) {
        for (const bk of await bankList(store, owner)) {
          const a = await bankAccess(`${owner}:${bk.id}`);
          if (!a) continue;
          const questions = (await bankQuestions(store, owner, bk.id)).length;
          const nTests = tests.filter((t) => t.owner === owner && (t.bankId || MAIN) === bk.id).length;
          // Someone else's empty starter bank is left out.
          if (owner !== me.id && bk.id === MAIN && !questions && !nTests && !(bk.assignedTo || []).length) continue;
          out.push({ id: refOf(owner, bk.id), name: bk.name, owner, mine: owner === me.id, level: a.level,
            assignedTo: a.level === 'edit' ? bk.assignedTo || [] : [], questions, tests: nTests });
        }
      }
      return json(out.sort((x, y) => (y.mine - x.mine) || x.owner.localeCompare(y.owner)));
    }
    if (p === '/api/qbank/banks' && m === 'POST') {
      const name = str((await body()).name, 60);
      if (!name) return json({ error: 'Give the bank a name, for example "Excel".' }, 400);
      const banks = await bankList(store, me.id);
      if (banks.length >= MAX_BANKS) return json({ error: `You can have at most ${MAX_BANKS} banks.` }, 400);
      const bk = { id: randHex(6), name, createdAt: Date.now() };
      banks.push(bk);
      await store.put(BANKS(me.id), { banks });
      return json({ ...bk, owner: me.id, mine: true, level: 'edit', assignedTo: [] });
    }
    if ((mm = p.match(/^\/api\/qbank\/banks\/([^/]+)\/rename$/)) && m === 'POST') {
      const a = await bankAccess(routeRef(mm[1]));
      if (!a) return json({ error: 'Bank not found' }, 404);
      if (a.level !== 'edit') return editOnly();
      const name = str((await body()).name, 60);
      if (!name) return json({ error: 'Give the bank a name.' }, 400);
      a.bk.name = name;
      await store.put(BANKS(a.owner), { banks: a.banks });
      return json(a.bk);
    }
    // Assign a bank to hosts. They can run its Knowledge Test and see the results, but only the owner and the admin edit questions.
    if ((mm = p.match(/^\/api\/qbank\/banks\/([^/]+)\/assign$/)) && m === 'POST') {
      const a = await bankAccess(routeRef(mm[1]));
      if (!a) return json({ error: 'Bank not found' }, 404);
      if (a.level !== 'edit') return editOnly();
      const b = await body();
      const before = a.bk.assignedTo || [];
      a.bk.assignedTo = share ? await share.clean(b.shares || b.hosts, a.owner) : [];
      await store.put(BANKS(a.owner), { banks: a.banks });
      if (share) await share.tell(before, a.bk.assignedTo, { what: 'question bank', title: a.bk.name, link: '/host?view=qbank' });
      return json({ ok: true, assignedTo: a.bk.assignedTo });
    }
    if ((mm = p.match(/^\/api\/qbank\/banks\/([^/]+)$/)) && m === 'DELETE') {
      const a = await bankAccess(routeRef(mm[1]));
      if (!a) return json({ error: 'Bank not found' }, 404);
      if (a.level !== 'edit') return editOnly();
      const tests = (await allTests()).filter((t) => t.owner === a.owner && (t.bankId || MAIN) === a.id);
      if (tests.length) return json({ error: `This bank has ${tests.length} test${tests.length === 1 ? '' : 's'}, so it cannot be deleted.` }, 400);
      await store.delete(BANK(a.owner, a.id));
      await store.put(BANKS(a.owner), { banks: a.banks.filter((x) => x.id !== a.id) });
      return json({ ok: true });
    }

    // Save a whole bank at once, from the question editor (the same editor as the Live quiz). Every question is checked first.
    if (p === '/api/qbank/bank/save' && m === 'POST') {
      const b = await body();
      const a = await bankAccess(b.bank);
      if (!a) return json({ error: 'Bank not found' }, 404);
      if (a.level !== 'edit') return editOnly();
      const list = Array.isArray(b.questions) ? b.questions : [];
      if (list.length > 1000) return json({ error: 'A bank can hold at most 1000 questions.' }, 400);
      const out = [], errors = [];
      list.forEach((q, i) => {
        const r = cleanQuestion(q || {});
        if (r.error) errors.push(`Question ${i + 1}: ${r.error.replace(/^Question \d+: /, '')}`);
        else out.push(r.q);
      });
      if (errors.length) return json({ error: errors.slice(0, 6).join(' · '), errors }, 400);
      await store.put(BANK(a.owner, a.id), { questions: out });
      return json({ questions: out });
    }

    // ---- questions (of one bank; the bank is ?bank=REF, or "main")
    if (p === '/api/qbank/bank' && m === 'GET') {
      const a = await bankAccess(url.searchParams.get('bank'));
      if (!a) return json({ error: 'Bank not found' }, 404);
      return json({ questions: await bankQuestions(store, a.owner, a.id), level: a.level });
    }
    if (p === '/api/qbank/bank' && m === 'POST') {
      const b = await body();
      const a = await bankAccess(b.bank);
      if (!a) return json({ error: 'Bank not found' }, 404);
      if (a.level !== 'edit') return editOnly();
      const r = cleanQuestion(b);
      if (r.error) return json({ error: r.error }, 400);
      const bank = (await store.get(BANK(a.owner, a.id))) || { questions: [] };
      if (bank.questions.length >= 1000) return json({ error: 'This bank is full (1000 questions). Remove some first.' }, 400);
      bank.questions.push(r.q);
      await store.put(BANK(a.owner, a.id), bank);
      return json(r.q);
    }
    if ((mm = p.match(/^\/api\/qbank\/bank\/([a-f0-9]{16})$/)) && m === 'DELETE') {
      const a = await bankAccess(url.searchParams.get('bank'));
      if (!a) return json({ error: 'Bank not found' }, 404);
      if (a.level !== 'edit') return editOnly();
      const bank = (await store.get(BANK(a.owner, a.id))) || { questions: [] };
      bank.questions = bank.questions.filter((q) => q.id !== mm[1]);
      await store.put(BANK(a.owner, a.id), bank);
      return json({ ok: true });
    }

    // ---- tests: a test belongs to its bank's owner. Hosts the bank is assigned to can run it too.
    if (p === '/api/qbank/tests' && m === 'GET') {
      const out = [];
      for (const t of await allTests()) {
        const a = await testAccess(t);
        if (!a) continue;
        t.bankId = t.bankId || MAIN;
        if (!t.code) {
          t.code = await newTestCode(store);
          await store.put(CODE(t.code), t.id);
          await store.put(TEST(t.id), t);
        }
        // A quiz's test: its quiz title, and the number of questions it can draw from now.
        const extra = t.quizId ? { quizTitle: (a.quiz && a.quiz.title) || '', poolSize: (await testPool(store, t)).length } : {};
        out.push({ ...shape(t), ...extra, ...(pickOf(t) === 'all' && t.quizId ? { total: extra.poolSize } : {}), level: a.level });
      }
      return json(out.sort((a, b) => b.createdAt - a.createdAt));
    }
    if (p === '/api/qbank/tests' && m === 'POST') {
      const b = await body();
      if (b.quizId) {
        // A Knowledge Test made from a quiz: one per quiz.
        const qa = await quizAccess(str(b.quizId, 60));
        if (!qa) return json({ error: 'Quiz not found' }, 404);
        if ((await allTests()).some((x) => x.quizId === qa.quiz.id)) return json({ error: 'This quiz already has a Self Assessment. Change its settings instead.' }, 409);
        const s = await testSettings(store, await testPool(store, { quizId: qa.quiz.id }), b, null);
        if (s.error) return json({ error: s.error }, 400);
        const code = await newTestCode(store);
        const t = { id: randHex(6), code, owner: qa.owner, createdBy: me.id, quizId: qa.quiz.id, bankId: null, ...s.settings, open: b.open !== false, createdAt: Date.now() };
        await store.put(TEST(t.id), t);
        await store.put(CODE(code), t.id);
        await store.put(QT(t.quizId), t.id);
        return json(shape(t));
      }
      const a = await bankAccess(b.bank);
      if (!a) return json({ error: 'Pick a question bank for this test.' }, 400);
      const s = await testSettings(store, await bankQuestions(store, a.owner, a.id), b, null);
      if (s.error) return json({ error: s.error }, 400);
      const code = await newTestCode(store);
      const t = { id: randHex(6), code, owner: a.owner, createdBy: me.id, bankId: a.id, ...s.settings, open: true, createdAt: Date.now() };
      await store.put(TEST(t.id), t);
      await store.put(CODE(code), t.id);
      return json(shape(t));
    }
    if ((mm = p.match(/^\/api\/qbank\/tests\/([a-f0-9]{12})\/update$/)) && m === 'POST') {
      const t = await store.get(TEST(mm[1]));
      if (!(await testAccess(t))) return notFound();
      const s = await testSettings(store, await testPool(store, t), await body(), t);
      if (s.error) return json({ error: s.error }, 400);
      const before = { sme: t.sme || {}, smeText: t.smeText || {}, panel: t.panel || [] };
      Object.assign(t, s.settings);
      await store.put(TEST(t.id), t);
      if (h.onSmeChanged) h.onSmeChanged(t, before).catch((e) => console.error('[review]', e.message)); // tell new question reviewers what is waiting
      return json(shape(t));
    }
    if ((mm = p.match(/^\/api\/qbank\/tests\/([a-f0-9]{12})\/open$/)) && m === 'POST') {
      const t = await store.get(TEST(mm[1]));
      if (!(await testAccess(t))) return notFound();
      const b = await body();
      t.open = !!b.open;
      await store.put(TEST(t.id), t);
      return json(shape(t));
    }
    if ((mm = p.match(/^\/api\/qbank\/tests\/([a-f0-9]{12})\/results$/)) && m === 'GET') {
      const t = await store.get(TEST(mm[1]));
      const acc = await testAccess(t);
      if (!acc) return notFound();
      const atts = [...(await store.list({ prefix: 'qb:attempt:' })).values()].filter((a) => a.testId === t.id);
      // Summary only: no question-by-question answers.
      const cats = new Map();
      const diffs = new Map();
      const add = (map, key, ok) => {
        const r = map.get(key) || { name: key, asked: 0, correct: 0 };
        r.asked++;
        if (ok) r.correct++;
        map.set(key, r);
      };
      for (const a of atts) {
        a.questions.forEach((q, i) => {
          const ans = a.answers[i];
          if (!ans) return;
          add(cats, q.category, ans.correct);
          add(diffs, q.difficulty, ans.correct);
        });
      }
      const pack = (map) => [...map.values()]
        .map((r) => ({ ...r, pct: r.asked ? Math.round((100 * r.correct) / r.asked) : 0 }))
        .sort((x, y) => x.name.localeCompare(y.name));
      const players = atts.map((a) => ({ id: a.id, name: a.name, email: a.email, score: a.score, total: a.questions.length, done: a.done, startedAt: a.startedAt, finishedAt: a.finishedAt || null, timeUsedMs: timeUsed(a), timedOut: !!a.timedOut, totalMinutes: a.clock ? a.clock.ms / 60000 : 0, away: a.away || 0, panel: a.panel || 0, awayQs: (a.awayQs || []).map((i) => i + 1),
        // Per-category right answers, for the Excel download.
        cats: a.questions.reduce((o, q, i) => { const k = q.category || ''; o[k] = o[k] || { asked: 0, correct: 0 }; o[k].asked++; if (a.answers[i] && a.answers[i].correct) o[k].correct++; return o; }, {}) }))
        .sort((x, y) => y.score - x.score);
      const finished = players.filter((x) => x.done);
      const average = finished.length ? Math.round((finished.reduce((n, x) => n + x.score, 0) / finished.length) * 10) / 10 : null;
      return json({ title: t.title, total: t.total, taken: players.length, finished: finished.length, average, canDelete: acc.level === 'edit',
        players, categories: pack(cats), difficulties: pack(diffs) });
    }

    // ---- delete taken attempts (the bank owner or the admin). Deleting an attempt also frees that email, so the player can take the test again.
    if ((mm = p.match(/^\/api\/qbank\/tests\/([a-f0-9]{12})\/attempts\/clear$/)) && m === 'POST') {
      const t = await store.get(TEST(mm[1]));
      const acc = await testAccess(t);
      if (!acc) return notFound();
      if (acc.level !== 'edit') return editOnly();
      const atts = [...(await store.list({ prefix: 'qb:attempt:' })).values()].filter((a) => a.testId === t.id);
      for (const a of atts) {
        await store.delete(ATT(a.id));
        const used = await store.get(USED(t.id, a.email));
        if (used && used.attemptId === a.id) await store.delete(USED(t.id, a.email));
      }
      return json({ ok: true, deleted: atts.length });
    }
    if ((mm = p.match(/^\/api\/qbank\/tests\/([a-f0-9]{12})\/attempts\/([a-f0-9]{8,32})\/delete$/)) && m === 'POST') {
      const t = await store.get(TEST(mm[1]));
      const acc = await testAccess(t);
      if (!acc) return notFound();
      if (acc.level !== 'edit') return editOnly();
      const a = await store.get(ATT(mm[2]));
      if (!a || a.testId !== t.id) return notFound();
      await store.delete(ATT(a.id));
      const used = await store.get(USED(t.id, a.email));
      if (used && used.attemptId === a.id) await store.delete(USED(t.id, a.email));
      return json({ ok: true });
    }
    // ---- retake requests: whoever can run the test can answer them.
    const retakeOk = async (rq) => {
      if (!rq) return false;
      const t = await store.get(TEST(rq.testId));
      return t ? !!(await testAccess(t)) : rq.owner === me.id;
    };
    if (p === '/api/qbank/retakes' && m === 'GET') {
      const all = [];
      for (const r of (await store.list({ prefix: 'qb:retake:' })).values()) if (await retakeOk(r)) all.push(r);
      return json(all.sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.at - a.at));
    }
    // Finished requests (declined, or used) can be removed. An approved one stays: it is what lets the player start again.
    if ((mm = p.match(/^\/api\/qbank\/retakes\/([a-f0-9]{8})\/delete$/)) && m === 'POST') {
      const rq = await store.get(RETAKE(mm[1]));
      if (!(await retakeOk(rq))) return notFound();
      if (rq.status === 'pending' || rq.status === 'approved') return json({ error: 'Decide this request first. Approved retakes cannot be removed until the player has used them.' }, 409);
      await store.delete(RETAKE(rq.id));
      return json({ ok: true });
    }
    if ((mm = p.match(/^\/api\/qbank\/retakes\/([a-f0-9]{8})\/decide$/)) && m === 'POST') {
      const rq = await store.get(RETAKE(mm[1]));
      if (!(await retakeOk(rq))) return notFound();
      if (rq.status !== 'pending') return json({ error: 'This request was already answered.' }, 409);
      const b = await body();
      rq.status = b.approve ? 'approved' : 'declined';
      rq.decidedAt = Date.now();
      rq.decidedBy = me.id;
      await store.put(RETAKE(rq.id), rq);
      if (!b.approve) await store.delete(RETAKE_OF(rq.testId, rq.email));
      return json(rq);
    }
    return null;
  }

  // ---------------------------------------------------------------- self assessment
  // A self-assessment attempt is an attempt built from a quiz's own questions. The answer is shown after each one.
  // Retakes use the same USED key as tests, keyed by the quiz id, so the host's allow step frees the email.
  async function startSelf(store, quiz, name, email) {
    const now = Date.now();
    const att = {
      id: randHex(16), source: 'self', reveal: true, testId: quiz.id, quizId: quiz.id, owner: quiz.owner || null,
      assignedTo: quiz.assignedTo || [], title: quiz.title, name, email, seconds: 20,
      questions: quiz.questions.map((q) => prepare({ ...q, id: q.id || randHex(8) })),
      untimed: !!quiz.noQuestionTimer, // "No timer per question" in the quiz: each question waits for the answer
      answers: [], index: 0, score: 0, done: false, startedAt: now, clock: newClock(quiz.practiceTotalMinutes || 0, now),
    };
    att.deadline = nextDeadline(att, now);
    await store.put(ATT(att.id), att);
    await store.put(USED(quiz.id, email), { attemptId: att.id, at: now });
    return att;
  }

  // A self-assessment attempt in the shape the host's Past games screens and CSV read.
  function selfRecord(att) {
    const results = att.questions.map((q, i) => {
      const a = att.answers[i];
      const points = !a ? 0 : typeof a.points === 'number' ? a.points : a.correct ? 1 : 0;
      return { correct: !!(a && a.correct), points, ...(a && a.mark ? { mark: a.mark.status, got: a.mark.got, max: a.mark.max } : {}) };
    });
    return {
      id: att.id, title: att.title, quizId: att.quizId, owner: att.owner, assignedTo: att.assignedTo || [],
      practiceName: att.name, practiceEmail: att.email, startedAt: att.startedAt,
      endedAt: att.finishedAt || null, savedAt: att.finishedAt || att.startedAt, finished: !!att.done,
      timeUsedMs: timeUsed(att), timedOut: !!att.timedOut, totalMinutes: att.clock ? att.clock.ms / 60000 : 0,
      away: att.away || 0, panel: att.panel || 0, awayQs: (att.awayQs || []).map((i) => i + 1),
      questions: att.questions,
      // Written answers, with their percentage and points, for the host to read and change.
      written: att.questions.map((q, i) => {
        if (q.type !== 'essay') return null;
        const a = att.answers[i];
        return { i, n: i + 1, text: q.text, modelAnswer: q.modelAnswer || q.rationale || '', max: essayMax(q), answer: a ? String(a.answer || '') : '', mark: a && a.mark ? a.mark : null };
      }).filter(Boolean),
      players: [{ name: att.name, score: scoreOf(att), correctCount: att.answers.filter((a) => a && a.correct).length, results }],
    };
  }

  // An attempt made by another feature (L&D courses): the questions are already chosen. `reveal` shows each answer
  // after it is given (a module quiz); `extra` is kept on the attempt (course, kind, test run).
  async function startCustom(store, { title, questions, seconds, totalMinutes, reveal, name, email, extra }) {
    const now = Date.now();
    const att = {
      id: randHex(16), source: 'course', reveal: !!reveal, testId: null, owner: null, title, name, email,
      seconds: seconds || 0, untimed: !seconds, questions: questions.map((q) => prepare({ ...q })),
      answers: [], index: 0, score: 0, done: false, startedAt: now, clock: newClock(totalMinutes || 0, now), ...(extra || {}),
    };
    att.deadline = nextDeadline(att, now);
    await store.put(ATT(att.id), att);
    return att;
  }
  // A finished-or-not attempt brought up to date (time-outs applied) without saving.
  const refresh = (att) => advance(att, Date.now());

  // A person (the quiz owner, the admin or a panel reviewer) marks a written answer by hand: a percentage from 0 to 100.
  // The points follow from it (the question's points x the percentage). Their mark replaces the system's.
  async function hostMark(store, id, i, input, by) {
    return locked(id, async () => {
      const att = await store.get(ATT(id));
      const q = att && att.questions[i];
      const a = att && att.answers[i];
      if (!q || q.type !== 'essay' || !a) return { error: 'That written answer was not found.' };
      const prev = a.mark || {};
      const v = Number(input && input.percent);
      if (!Number.isFinite(v)) return { error: 'Give a percentage from 0 to 100.' };
      const max = essayMax(q), percent = Math.min(100, Math.max(0, Math.round(v * 10) / 10));
      const was = prev.status ? pctOf(prev) : 0;
      a.mark = { status: 'host', percent, got: pointsFor(max, percent), max, points: [], comment: input && typeof input.comment === 'string' ? input.comment.trim().slice(0, 600) : percent !== was ? '' : prev.comment || '', by, at: Date.now(),
        system: prev.status === 'marked' ? { got: prev.got, max: prev.max, percent: pctOf(prev), comment: prev.comment || '', ...(prev.unsure ? { unsure: true } : {}) } : prev.system };
      a.points = share(a.mark);
      a.correct = isRight(a.mark);
      att.score = scoreOf(att);
      await store.put(ATT(id), att);
      return { att };
    });
  }

  // Once: Self Assessment and Knowledge Tests become one "Self Assessment" per quiz (a test record with quizId).
  //   - A quiz with a test keeps the test's settings; its Self Assessment code also opens it.
  //   - A quiz with only Self Assessment gets a test like it: all questions in quiz order, the right answer after each,
  //     each question's own time (or none), the same total time, open if Self Assessment was on; its code still works.
  //   - Who has taken it (once per email) and waiting retake requests carry over. Earlier attempts stay as they are.
  async function practiceToAssessments(store) {
    const tests = [...(await store.list({ prefix: 'qb:test:' })).values()].filter(Boolean);
    const byQuiz = new Map(tests.filter((t) => t.quizId).map((t) => [t.quizId, t]));
    for (const t of byQuiz.values()) if (!(await store.get(QT(t.quizId)))) await store.put(QT(t.quizId), t.id);
    const selfQuizIds = new Set([...(await store.list({ prefix: 'qb:attempt:' })).values()].filter((a) => a && a.source === 'self').map((a) => a.quizId));
    const moved = [];
    for (const q of (await store.list({ prefix: 'quiz:' })).values()) {
      if (!q || q.selfMovedTo) continue;
      const had = q.practiceOn || q.practiceSlug || selfQuizIds.has(q.id);
      if (!had) continue;
      let t = byQuiz.get(q.id);
      if (t) {
        moved.push({ quiz: q.id, test: t.id, merged: true });
      } else {
        const code = await newTestCode(store);
        t = { id: randHex(6), code, owner: q.owner || null, createdBy: q.owner || null, quizId: q.id, bankId: null, title: q.title || 'Self Assessment',
          pick: 'all', keepOrder: true, reveal: true, timing: q.noQuestionTimer ? 'none' : 'quiz', seconds: 30, count: 0, draw: [], total: (q.questions || []).length,
          totalMinutes: q.practiceTotalMinutes || 0, groupIds: [], opensAt: null, closesAt: null, open: !!q.practiceOn, createdAt: Date.now() };
        await store.put(TEST(t.id), t);
        await store.put(CODE(code), t.id);
        await store.put(QT(q.id), t.id);
        moved.push({ quiz: q.id, test: t.id, merged: false });
      }
      if (q.practiceSlug) await store.put('practiceslug:' + q.practiceSlug, q.id); // the old code keeps opening it
      // Once per email: those who took the Self Assessment count as having taken this one.
      for (const [k, v] of await store.list({ prefix: 'qb:used:' + q.id + ':' })) {
        const email = k.slice(('qb:used:' + q.id + ':').length);
        if (!(await store.get(USED(t.id, email)))) await store.put(USED(t.id, email), v);
      }
      // Waiting retake requests become requests for this one.
      for (const [k, v] of await store.list({ prefix: 'retake:' + q.id + ':' })) {
        if (!v || !v.email) continue;
        if (!(await store.get(RETAKE_OF(t.id, v.email)))) {
          const rq = { id: randHex(4), testId: t.id, owner: t.owner, title: t.title, email: v.email, name: v.name || '', status: 'pending', at: v.requestedAt || Date.now() };
          await store.put(RETAKE(rq.id), rq);
          await store.put(RETAKE_OF(t.id, v.email), rq.id);
        }
        await store.delete(k);
      }
      await store.put('quiz:' + q.id, { ...q, selfMovedTo: t.id });
    }
    return moved;
  }

  return { publicRoute, hostRoute, newTestCode, startSelf, selfRecord, USED, ATT, QT, TEST, locked, scoreOfAtt: (a) => scoreOf(a), cleanQuestion, startCustom, reportRows, refresh, publicQuestion, hostMark, remark, scoreOf, practiceToAssessments };
}
