// Music and short sounds for the dashboard (the board screen). Only the dashboard plays sound; the host window never does.
// Library tracks ('lib:<id>') loop during a phase. Sounds are made with Web Audio. 'random' picks one each time.
(function () {
  const KEY = 'ql:music';
  const LIB_RE = /^lib:[a-f0-9]{16}$/;
  // Built-in sounds: only Tick. Everything else is an uploaded sound effect.
  const COUNTDOWN_SOUNDS = ['tick'];
  const START_SOUNDS = [];
  const TIMEUP_SOUNDS = [];
  const DEFAULTS = {
    on: true,
    tracks: { lobby: 'off', question: 'off', leaderboard: 'off', final: 'off' },
    countdown: 'tick',
    startCue: 'off',
    timeup: 'off',
  };

  const isTrack = (x) => x === 'off' || x === 'random' || LIB_RE.test(x);
  const pick = (x, list, d) => (list.indexOf(x) >= 0 || x === 'random' || x === 'off' || LIB_RE.test(x) ? x : d); // a built-in sound, Random, off, or an uploaded clip
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const choose = (list) => list[Math.floor(Math.random() * list.length)];

  // Clean up settings from the server; anything unknown falls back to the default.
  function normalize(v) {
    const o = v && typeof v === 'object' ? v : {};
    const t = o.tracks && typeof o.tracks === 'object' ? o.tracks : {};
    const one = (x, d) => (isTrack(x) ? x : d);
    return {
      on: o.on !== false,
      tracks: {
        lobby: one(t.lobby, DEFAULTS.tracks.lobby),
        question: one(t.question, DEFAULTS.tracks.question),
        leaderboard: one(t.leaderboard, DEFAULTS.tracks.leaderboard),
        final: one(t.final, DEFAULTS.tracks.final),
      },
      countdown: pick(o.countdown, ['off'].concat(COUNTDOWN_SOUNDS), DEFAULTS.countdown),
      startCue: pick(o.startCue, ['off'].concat(START_SOUNDS), DEFAULTS.startCue),
      timeup: pick(o.timeup, ['off'].concat(TIMEUP_SOUNDS), DEFAULTS.timeup),
      pool: Array.isArray(o.pool) ? o.pool.filter((x) => LIB_RE.test(x)) : [], // Random pool for question music; empty = all tracks
      soundPool: Array.isArray(o.soundPool) ? o.soundPool.filter((x) => x === 'tick' || LIB_RE.test(x)) : [], // countdown Random list; empty = all
      openPool: Array.isArray(o.openPool) ? o.openPool.filter((x) => LIB_RE.test(x)) : [], // question-open Random list; empty = all
      timePool: Array.isArray(o.timePool) ? o.timePool.filter((x) => LIB_RE.test(x)) : [], // time-up Random list; empty = all
    };
  }

  let ctx = null, master = null, sfx = null, keepTimer = null, countTimer = null, noise = null;
  const MUSIC_FADE = 0.5; // seconds: library tracks fade in and out over this time
  let track = null;                     // { want, bus, src } for the playing library track
  let started = false, muted = false;
  let settings = normalize(DEFAULTS), st = null, clockOffset = 0;
  let lastQ = null, lastState = null, lastSec = null, timeUpFor = null;
  let libToken = 0;                     // changes on every track switch, so a late load cannot start an old track
  let libIds = [];
  let sfxIds = [];                      // ids of the uploaded sound effects                      // ids of all library tracks, for Random
  let phaseKey = null, phasePick = null; // the random library track chosen for the current phase
  let played = 0;                       // sounds played so far (for checks)
  const oneShots = new Set();           // uploaded clips playing once (start, countdown, time up), so "off" can stop them
  const libBuffers = new Map();         // id -> AudioBuffer
  const libLoading = new Map();         // id -> promise
  try { muted = localStorage.getItem(KEY) === 'muted'; } catch (e) { /* storage may be blocked */ }

  // Any sound at all: the page has started its audio, is not muted, and the host has music switched on.
  let offlineNow = false;              // the connection is lost: quiet until a fresh update arrives
  const audible = () => !!ctx && started && !muted && !offlineNow && settings.on !== false;

  // One short tone with a quick attack and a fade out.
  function note(freq, t, dur, vol, type, cutoff) {
    const o = ctx.createOscillator(); const g = ctx.createGain(); const f = ctx.createBiquadFilter();
    o.type = type; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.value = cutoff || 2000;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.08, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // A short swoosh of filtered noise, about a second long.
  function whoosh(t) {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain();
    src.buffer = noise; f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    src.connect(f); f.connect(g); g.connect(sfx);
    src.start(t); src.stop(t + 1);
  }

  // A low gong: a fundamental with inharmonic partials, ringing for about three seconds.
  function gong(t) {
    [[110, 0.26, 3.6], [277, 0.12, 2.8], [540, 0.08, 2.2], [893, 0.05, 1.8]].forEach(([f, v, d]) => note(f, t, d, v, 'sine', 4000));
  }

  // Each sound takes a start time. Time-up sounds run at least two seconds.
  const SOUNDS = {
    tick: (t) => note(1200, t, 0.05, 0.25, 'square', 3000),
    heartbeat: (t) => { note(90, t, 0.12, 0.5, 'sine', 200); note(90, t + 0.18, 0.12, 0.4, 'sine', 200); },
    woodblock: (t) => note(1800, t, 0.05, 0.22, 'sine', 4000),
    pluck: (t) => note(660, t, 0.4, 0.2, 'triangle', 2500),
    chime: (t) => [76, 81].forEach((m, i) => note(mtof(m), t + i * 0.12, 0.6, 0.07, 'sine', 4000)),
    bell: (t) => note(mtof(84), t, 1.6, 0.08, 'sine', 6000),
    sparkle: (t) => [88, 91, 95, 100, 103].forEach((m, i) => note(mtof(m), t + i * 0.12, 0.5, 0.06, 'sine', 8000)),
    whoosh: (t) => whoosh(t),
    fanfare: (t) => [72, 76, 79, 84].forEach((m, i) => note(mtof(m), t + i * 0.3, i === 3 ? 1.6 : 0.35, 0.09, 'triangle', 3500)),
    gong: (t) => gong(t),
    buzzer: (t) => note(150, t, 2.2, 0.12, 'sawtooth', 700),
    drumroll: (t) => { for (let i = 0; i < 40; i++) note(180, t + i * 0.06, 0.04, 0.03 + 0.07 * (i / 40), 'square', 1500); },
    warning: (t) => { for (let i = 0; i < 10; i++) note(i % 2 ? 660 : 880, t + i * 0.25, 0.24, 0.11, 'triangle', 3000); },
  };

  // 'random' becomes one sound from the list, chosen each time it plays.
  function soundFor(name, list) {
    if (name === 'random') return randomSound(list);
    return name;
  }

  // Random sound: one of the sounds in this list and the uploaded sound effects, limited to the profile's sound pool if it has one.
  function randomSound(list, avoid, pool) {
    let c = list.concat(sfxIds);
    if (pool && pool.length) c = c.filter((x) => pool.includes(x)); // each Random has its own list; empty = all
    if (avoid && c.length > 1) c = c.filter((x) => x !== avoid); // a different sound from the one already played for this question
    return c.length ? choose(c) : null;
  }

  // The sound played at question open, remembered for the question so time up can pick a different one when both are Random.
  let openPick = null, openPickFor = null;

  function playSound(name, t) {
    if (LIB_RE.test(name)) { // an uploaded clip: one play, no loop, no fade
      loadLib(name.slice(4)).then((audio) => {
        if (!audio || !audible()) return;
        const src = ctx.createBufferSource();
        src.buffer = audio; src.connect(master);
        src.onended = () => oneShots.delete(src);
        oneShots.add(src);
        src.start(Math.max(ctx.currentTime, t));
        played++;
      });
      return;
    }
    if (!audible()) return;
    const fn = SOUNDS[name];
    if (fn) { fn(t); played++; }
  }

  // Load the uploaded clips chosen in the settings before they are needed, so the first tick is not late.
  function preloadClips() {
    [settings.countdown, settings.startCue, settings.timeup].forEach((v) => { if (LIB_RE.test(v)) loadLib(v.slice(4)); });
    sfxIds.forEach((id) => loadLib(id.slice(4)));
  }

  // Library tracks are fetched and decoded once per page, then looped.
  function loadLib(id) {
    if (libBuffers.has(id)) return Promise.resolve(libBuffers.get(id));
    if (libLoading.has(id)) return libLoading.get(id);
    const pr = fetch('/api/music/' + id + '/audio')
      .then((r) => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((audio) => { libBuffers.set(id, audio); libLoading.delete(id); return audio; })
      .catch(() => { libLoading.delete(id); return null; });
    libLoading.set(id, pr);
    return pr;
  }

  // The ids of the library tracks, for Random. Fetched when the dashboard starts and at each new phase.
  function refreshLibIds() {
    fetch('/api/music/sfx-ids', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((ids) => { if (Array.isArray(ids)) { sfxIds = ids.filter((x) => LIB_RE.test(x)); preloadClips(); } })
      .catch(() => {});
    return fetch('/api/music/ids', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((ids) => { if (Array.isArray(ids)) libIds = ids.filter((x) => LIB_RE.test(x)); })
      .catch(() => {});
  }

  function fade(node, value, secs) {
    const now = ctx.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(value, now + secs);
  }

  // Fade out and stop the playing track, if any.
  function stopTrack() {
    if (!track) return;
    const old = track;
    track = null;
    fade(old.bus, 0, MUSIC_FADE);
    try { old.src.stop(ctx.currentTime + MUSIC_FADE + 0.05); } catch (e) { /* already stopped */ }
    setTimeout(() => { try { old.bus.disconnect(); } catch (e) { /* already gone */ } }, (MUSIC_FADE + 0.2) * 1000);
  }

  // The host switched music off: stop the track, anything still loading, and every clip that is playing, at once.
  function silenceAll() {
    if (!ctx) return;
    libToken++;
    stopTrack();
    for (const src of oneShots) { try { src.stop(); } catch (e) { /* already stopped */ } }
    oneShots.clear();
  }

  // Start a library track, looped. Until it has loaded, the current track keeps playing.
  function playLib(want) {
    const token = ++libToken;
    loadLib(want.slice(4)).then((audio) => {
      if (token !== libToken || !ctx || settings.on === false || offlineNow) return;
      if (!audio) { playTrack('off'); return; } // deleted or unreadable: silence
      stopTrack();
      const bus = ctx.createGain();
      bus.gain.value = 0; bus.connect(master);
      fade(bus, 1, MUSIC_FADE);
      const src = ctx.createBufferSource();
      src.buffer = audio; src.loop = true; src.connect(bus);
      src.start(ctx.currentTime + 0.1);
      track = { want: want, bus: bus, src: src };
    });
  }

  // Switch the playing track: a library track, or 'off' for silence.
  function playTrack(want) {
    if (!ctx) return;
    if (track && track.want === want) return;
    if (LIB_RE.test(want)) { playLib(want); return; }
    libToken++;                         // cancel any library track still loading
    stopTrack();
  }

  // The track for the current phase: a library track, 'off', 'random' (resolved to a track), or null (no change).
  function trackFor(s) {
    if (!s || !settings.on) return settings.on ? null : 'off';
    const t = settings.tracks;
    let v = null;
    if (s.state === 'lobby') v = t.lobby;
    else if (s.state === 'question') {
      if (timeUpFor === s.qIndex || (s.endsAt && s.endsAt - (Date.now() + clockOffset) <= 0)) return null; // time is up: no question music restarts
      v = t.question;
    }
    else if (s.state === 'reveal') return null; // after the time up sound, no question music comes back
    else if (s.state === 'leaderboard') v = t.leaderboard;
    else if (s.state === 'ended') v = t.final;
    if (v === 'random') return phasePick || 'off';
    return v;
  }

  // Random track: question music uses the profile's pool when it has one; other phases use the whole library.
  function pickRandom(key) {
    let ids = libIds;
    if (key.startsWith('question|') && settings.pool && settings.pool.length) ids = libIds.filter((x) => settings.pool.includes(x));
    return ids.length ? choose(ids) : null;
  }

  // Time is up, or everyone has answered: stop the question music and play the time-up sound, once per question.
  function timeUp() {
    if (!ctx || !st || timeUpFor === st.qIndex) return;
    timeUpFor = st.qIndex;
    stopTrack();
    // The buzzer waits for the music's fade-out, so the two never play over each other.
    if (audible() && settings.timeup !== 'off') {
      const avoid = openPickFor === st.qIndex ? openPick : null;
      const name = settings.timeup === 'random' ? randomSound(TIMEUP_SOUNDS, avoid, settings.timePool) : settings.timeup;
      if (name) playSound(name, ctx.currentTime + MUSIC_FADE + 0.02);
    }
  }

  // Browsers can pause the audio (tab hidden, device change, idle). Resume it whenever it is paused and music is on.
  function keepAlive() {
    if (!ctx || !started || muted) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  function startMusic() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(master);
    }
    ctx.resume().catch(() => {});
    started = true; muted = false; save();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 1.5);
    clearInterval(keepTimer); keepTimer = setInterval(keepAlive, 1000);
    clearInterval(countTimer); countTimer = setInterval(checkCountdown, 250);
    const want = trackFor(st);
    playTrack(want === null || want === undefined ? 'off' : want);
  }

  // Short sounds on top of the music.
  function startCue() {
    if (!audible()) return;
    const name = settings.startCue === 'random' ? randomSound(START_SOUNDS, null, settings.openPool) : settings.startCue;
    openPick = name; openPickFor = st ? st.qIndex : null;
    if (name) playSound(name, ctx.currentTime + 0.05);
  }

  function cue(kind) {
    if (!audible()) return;
    const t = ctx.currentTime + 0.05;
    const notes = kind === 'leaderboard' ? [69, 73, 76, 81] : [76, 81];
    notes.forEach((m, i) => note(mtof(m), t + i * 0.12, 0.6, 0.07, 'sine', 4000));
  }

  // The countdown: one sound every second of the question, and the time-up sound when the time runs out.
  function checkCountdown() {
    if (!audible() || !st || !st.endsAt || st.paused || st.state !== 'question') return;
    const now = Date.now() + clockOffset;
    if (st.readyUntil && now < st.readyUntil) return;
    const rem = st.endsAt - now;
    if (rem <= 0) {
      if (rem > -3000) timeUp(); // time has run out
      return;
    }
    const sec = Math.ceil(rem / 1000);
    if (sec === lastSec) return;
    lastSec = sec;
    if (settings.countdown !== 'off') playSound(countdownSound(), ctx.currentTime + 0.02);
  }

  // Random countdown: one sound is chosen per question and repeated every second until time is up.
  let countdownPick = null, countdownPickFor = null;
  function countdownSound() {
    if (settings.countdown !== 'random') return settings.countdown;
    if (countdownPickFor !== st.qIndex || !countdownPick) { countdownPick = randomSound(COUNTDOWN_SOUNDS, null, settings.soundPool); countdownPickFor = st.qIndex; }
    return countdownPick;
  }

  function save() { try { localStorage.setItem(KEY, muted ? 'muted' : 'on'); } catch (e) { /* ignore */ } }

  function applyTrack() {
    if (!started || offlineNow) return;
    const want = trackFor(st);
    if (want !== null && want !== undefined) playTrack(want);
  }

  function onState(next) {
    if (!next) return;
    const prev = st;
    // The dashboard calls this on every redraw, often with the same state again. Only a new state moves the clock,
    // otherwise the countdown would freeze at the time of that state.
    if (next !== st) {
      st = next;
      clockOffset = next.serverNow ? next.serverNow - Date.now() : 0;
      const wasOn = settings.on !== false;
      settings = normalize(next.music);
      if (wasOn && settings.on === false) silenceAll(); // switched off: everything stops now
    }
    // A new phase (state or question) chooses a new random library track, once.
    // Reveal belongs to the same question as the question itself, so it keeps the same random track.
    const key = (next.state === 'reveal' ? 'question' : next.state) + '|' + next.qIndex;
    if (key !== phaseKey) {
      phaseKey = key;
      phasePick = pickRandom(key);
      refreshLibIds().then(() => {
        if (!phasePick) { phasePick = pickRandom(key); if (phasePick) applyTrack(); }
      });
    }
    // Everyone has answered: the server reveals early. That is the same moment as time up for the sounds.
    if (next.state === 'reveal' && prev && prev.state === 'question' && prev.qIndex === next.qIndex &&
        next.answered > 0 && next.answered >= (next.online || 0)) timeUp();
    if (next.state === 'question' && next.qIndex !== lastQ) {
      lastQ = next.qIndex; lastSec = null;
      startCue();
    }
    if (next.state === 'leaderboard' && lastState !== 'leaderboard') cue('leaderboard');
    lastState = next.state;
    applyTrack();
  }

  // The dashboard starts its music on its own. Browsers can block sound until someone has clicked or tapped the page,
  // so if they do, the music starts at the first click or tap anywhere on the screen. There is no button.
  function autoStart() {
    muted = false; save(); // the dashboard has no mute control, so it always starts unmuted
    document.addEventListener('visibilitychange', keepAlive);
    refreshLibIds();
    startMusic();
    if (ctx && ctx.state === 'running') return;
    const events = ['pointerdown', 'keydown', 'touchstart'];
    const unlock = () => {
      if (!ctx) return;
      ctx.resume().then(() => {
        if (ctx.state === 'running') events.forEach((e) => document.removeEventListener(e, unlock, true));
      }).catch(() => {});
    };
    events.forEach((e) => document.addEventListener(e, unlock, true));
  }

  window.QLMusic = {
    onState: onState,
    // Connection lost: the dashboard cannot hear the host switch music off, so it goes quiet until the next update.
    offline: function () { offlineNow = true; silenceAll(); },
    online: function () { offlineNow = false; },
    status: function () {
      return { started: started, muted: muted, track: track ? track.want : null, want: track ? track.want : null,
        ctxState: ctx ? ctx.state : null, settings: settings, volume: master ? master.gain.value : null, libTracks: libIds.length, played: played, oneShots: oneShots.size };
    },
  };
  // A dashboard opened on its own plays its music. One shown inside the host page (an embedded frame) stays silent,
  // so the host window never makes sound.
  const framed = window.top !== window.self;
  if (document.currentScript && document.currentScript.dataset.role === 'board' && !framed) autoStart();
})();
