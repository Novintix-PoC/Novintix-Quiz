/* Quiz Live — tiny real-time client (WebSocket with auto-reconnect).
   Same shape as the socket.io calls the pages use: io(), on(), emit(event, data, ack), connect(), disconnect(). */
(function () {
  function io(opts) {
    opts = opts || {};
    var handlers = {};
    var ws = null;
    var seq = 0;
    var acks = new Map();
    var queue = [];
    var manual = false;
    var retry = 0;
    var pingTimer = null;

    var sock = {
      connected: false,
      on: function (e, f) { (handlers[e] = handlers[e] || []).push(f); return sock; },
      emit: function (e, d, ack) {
        var id = 0;
        if (typeof ack === 'function') { id = ++seq; acks.set(id, ack); }
        var msg = JSON.stringify({ t: 'emit', e: e, d: d === undefined ? null : d, id: id });
        if (sock.connected) ws.send(msg); else queue.push(msg);
        return sock;
      },
      connect: function () { manual = false; open(); return sock; },
      disconnect: function () { manual = true; if (ws) ws.close(); return sock; },
    };

    function fire(e, d) {
      (handlers[e] || []).forEach(function (f) { try { f(d); } catch (x) { console.error(x); } });
    }

    function failPending() {
      acks.forEach(function (f) { try { f({ ok: false, error: 'Connection lost. Reconnecting…' }); } catch (x) {} });
      acks.clear();
    }

    function open() {
      if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
      var url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
      ws = new WebSocket(url);
      ws.onopen = function () {
        sock.connected = true;
        retry = 0;
        var q = queue; queue = [];
        q.forEach(function (m) { ws.send(m); });
        clearInterval(pingTimer);
        // Keep the connection alive while people wait in the lobby.
        pingTimer = setInterval(function () { if (sock.connected) ws.send('{"t":"ping"}'); }, 30000);
        fire('connect');
      };
      ws.onmessage = function (ev) {
        var m;
        try { m = JSON.parse(ev.data); } catch (x) { return; }
        if (m.t === 'ack') {
          var f = acks.get(m.id);
          acks.delete(m.id);
          if (f) f(m.d);
        } else if (m.t === 'evt') {
          fire(m.e, m.d);
        }
      };
      ws.onclose = function () {
        var was = sock.connected;
        sock.connected = false;
        clearInterval(pingTimer);
        failPending();
        if (was) fire('disconnect');
        if (!manual) {
          retry = Math.min(retry + 1, 8);
          setTimeout(open, 400 * retry + Math.random() * 600);
        }
      };
      ws.onerror = function () {};
    }

    if (opts.autoConnect !== false) open();
    return sock;
  }
  window.io = io;
})();
