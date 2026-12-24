var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/health-page.js
var HEALTH_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>RTC Worker Health</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #0b1020;
    --panel: #141b31;
    --panel-2: #1b2540;
    --line: #2a3557;
    --text: #e8edff;
    --muted: #9aa7cc;
    --pass: #34d399;
    --fail: #fb7185;
    --skip: #fbbf24;
    --run: #60a5fa;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    color: var(--text);
    background:
      radial-gradient(900px 500px at 15% -10%, #1e3a5f55, transparent 60%),
      radial-gradient(700px 400px at 100% 0%, #3b1d5a55, transparent 55%),
      var(--bg);
  }
  .wrap { max-width: 940px; margin: 0 auto; padding: 40px 20px 64px; }
  header { display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start; justify-content: space-between; }
  h1 { margin: 0; font-size: 1.7rem; letter-spacing: -0.02em; }
  .sub { margin: 6px 0 0; color: var(--muted); font-size: 0.9rem; }
  .badge {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 8px 14px; border-radius: 999px;
    font-size: 0.85rem; font-weight: 600;
    border: 1px solid var(--line); background: var(--panel);
    white-space: nowrap;
  }
  .badge .led { width: 9px; height: 9px; border-radius: 50%; background: var(--muted); box-shadow: 0 0 0 4px #ffffff0d; }
  .badge.good .led { background: var(--pass); box-shadow: 0 0 0 4px #34d39922; }
  .badge.warn .led { background: var(--skip); box-shadow: 0 0 0 4px #fbbf2422; }
  .badge.bad  .led { background: var(--fail); box-shadow: 0 0 0 4px #fb718522; }

  .toolbar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 12px;
    margin: 26px 0 18px;
  }
  button {
    font: inherit; font-weight: 600; cursor: pointer;
    padding: 10px 18px; border-radius: 10px;
    color: #07101f; background: linear-gradient(180deg, #93c5fd, #60a5fa);
    border: 0; box-shadow: 0 6px 18px #3b82f633;
  }
  button:hover { filter: brightness(1.07); }
  button:disabled { opacity: 0.55; cursor: default; filter: none; }
  .meta { color: var(--muted); font-size: 0.85rem; }
  .meta a { color: #93c5fd; }
  .track { flex: 1 1 160px; height: 6px; border-radius: 999px; background: var(--panel-2); overflow: hidden; }
  .track > div { height: 100%; width: 0; border-radius: 999px; background: linear-gradient(90deg, #60a5fa, #34d399); transition: width 240ms ease; }

  .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 28px; }
  .stat { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; }
  .stat .n { font-size: 1.7rem; font-weight: 700; line-height: 1; }
  .stat .l { margin-top: 6px; font-size: 0.78rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .stat.pass .n { color: var(--pass); }
  .stat.fail .n { color: var(--fail); }
  .stat.skip .n { color: var(--skip); }

  .group-title {
    margin: 24px 0 10px; font-size: 0.75rem; font-weight: 700;
    text-transform: uppercase; letter-spacing: 0.12em; color: var(--muted);
  }
  .check {
    display: flex; align-items: flex-start; gap: 14px;
    background: var(--panel); border: 1px solid var(--line); border-radius: 13px;
    padding: 14px 16px; margin-bottom: 9px;
    transition: border-color 180ms ease, background 180ms ease;
  }
  .check.pass { border-color: #34d39944; }
  .check.fail { border-color: #fb718566; background: #2a1626aa; }
  .check.skip { border-color: #fbbf2444; }
  .check.running { border-color: #60a5fa66; }
  .check-icon { flex: 0 0 22px; height: 22px; display: grid; place-items: center; font-weight: 800; font-size: 0.85rem; }
  .check.pass .check-icon { color: var(--pass); }
  .check.fail .check-icon { color: var(--fail); }
  .check.skip .check-icon { color: var(--skip); }
  .check.running .check-icon { color: var(--run); }
  .check.pending .check-icon { color: var(--muted); }
  .check-body { flex: 1; min-width: 0; }
  .check-top { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
  .check-name { font-weight: 600; font-size: 0.96rem; }
  .check-status { font-size: 0.75rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }
  .check.pass .check-status { color: var(--pass); }
  .check.fail .check-status { color: var(--fail); }
  .check.skip .check-status { color: var(--skip); }
  .check.running .check-status { color: var(--run); }
  .check-endpoint, .check-message { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; }
  .check-endpoint { color: #7f8cb5; margin-top: 3px; }
  .check-message { margin-top: 7px; color: var(--muted); overflow-wrap: anywhere; }
  .check.fail .check-message { color: #ffc2cd; }
  .check-time { flex: 0 0 auto; color: #6f7ca6; font-family: ui-monospace, monospace; font-size: 0.75rem; padding-top: 3px; }

  .spinner {
    width: 14px; height: 14px; border-radius: 50%;
    border: 2px solid #60a5fa44; border-top-color: #60a5fa;
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  footer { margin-top: 32px; color: #6f7ca6; font-size: 0.78rem; line-height: 1.6; }
  @media (max-width: 560px) {
    .summary { grid-template-columns: 1fr 1fr 1fr; gap: 8px; }
    .stat { padding: 12px; }
    .check-time { display: none; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>RTC Worker Health</h1>
      <p class="sub">Live end-to-end checks against this worker &middot; no caching, fresh run on every visit</p>
    </div>
    <div id="overall-badge" class="badge"><span class="led"></span><span id="badge-text">Starting&hellip;</span></div>
  </header>

  <div class="toolbar">
    <button id="run-btn" type="button">Run all checks</button>
    <div class="track"><div id="progress-bar"></div></div>
    <span class="meta">Last run: <span id="last-run">never</span></span>
  </div>

  <div class="summary" id="summary"></div>
  <main id="checks"></main>
  <footer>
    Each check calls the worker's real endpoints, including WebSocket signalling and a full
    spectator offer/answer round-trip. For a machine-readable status snapshot use
    <a href="/health?format=json">/health?format=json</a>.
  </footer>
</div>

<script>
(function () {
  'use strict';

  var origin = location.origin;
  var wsScheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  var running = false;

  var els = {
    badge: document.getElementById('overall-badge'),
    badgeText: document.getElementById('badge-text'),
    summary: document.getElementById('summary'),
    list: document.getElementById('checks'),
    runBtn: document.getElementById('run-btn'),
    lastRun: document.getElementById('last-run'),
    progress: document.getElementById('progress-bar')
  };

  function assert(cond, msg) { if (!cond) throw new Error(msg); }

  function SkipError(msg) { this.message = msg; this.name = 'SkipError'; }
  SkipError.prototype = Object.create(Error.prototype);
  SkipError.prototype.constructor = SkipError;
  function skip(msg) { throw new SkipError(msg); }

  function randomId() {
    var bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  }

  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error(message));
      }, ms);
      promise.then(
        function (v) { if (done) return; done = true; clearTimeout(timer); resolve(v); },
        function (e) { if (done) return; done = true; clearTimeout(timer); reject(e); }
      );
    });
  }

  async function getJson(path, init) {
    var res = await fetch(origin + path, init);
    var text = await res.text();
    var data;
    try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
    return { res: res, data: data };
  }

  // WebSocket wrapper that queues messages so fast replies are never missed.
  function connectWS(path) {
    return new Promise(function (resolve, reject) {
      var ws = new WebSocket(wsScheme + '//' + location.host + path);
      var queue = [];
      var waiters = [];
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { ws.close(); } catch (e) {}
        reject(new Error('WebSocket connection timed out'));
      }, 8000);

      ws.addEventListener('error', function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error('WebSocket connection failed'));
      });

      ws.addEventListener('message', function (ev) {
        var msg;
        try { msg = JSON.parse(ev.data); } catch (e) { msg = { raw: ev.data }; }
        var waiter = waiters.shift();
        if (waiter) { clearTimeout(waiter.timer); waiter.resolve(msg); }
        else queue.push(msg);
      });

      ws.addEventListener('open', function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({
          next: function (ms) {
            if (queue.length) return Promise.resolve(queue.shift());
            return new Promise(function (res, rej) {
              var entry = { resolve: res, reject: rej, timer: null };
              entry.timer = setTimeout(function () {
                var i = waiters.indexOf(entry);
                if (i !== -1) waiters.splice(i, 1);
                rej(new Error('Timed out waiting for a signalling message'));
              }, ms || 8000);
              waiters.push(entry);
            });
          },
          send: function (obj) { ws.send(JSON.stringify(obj)); },
          close: function () { try { ws.close(); } catch (e) {} }
        });
      });
    });
  }

  async function checkJsonHealth() {
    var r = await getJson('/health?format=json');
    assert(r.res.ok, 'health endpoint returned HTTP ' + r.res.status);
    assert(r.data.ok === true, 'health payload missing ok:true');
    assert(r.data.features && r.data.features.roomSignaling, 'feature flags missing');
    return 'service ' + r.data.service + ', ' + Object.keys(r.data.features).length + ' features reported';
  }

  async function checkRoomCodes() {
    var r = await getJson('/api/rooms', { method: 'POST' });
    assert(r.res.ok, 'room creation returned HTTP ' + r.res.status);
    assert(/^[A-Z2-9]{6}$/.test(r.data.code || ''), 'invalid room code: ' + r.data.code);
    return 'room code ' + r.data.code;
  }

  async function checkWirelessCodes() {
    var r = await getJson('/api/wireless/rooms', { method: 'POST' });
    assert(r.res.ok, 'wireless room creation returned HTTP ' + r.res.status);
    assert(/^[A-Z2-9]{6}$/.test(r.data.code || ''), 'invalid wireless code: ' + r.data.code);
    return 'wireless code ' + r.data.code;
  }

  async function checkWirelessIce() {
    var r = await getJson('/api/wireless/ice');
    assert(r.res.ok, 'wireless ICE returned HTTP ' + r.res.status);
    var urls = [];
    (r.data.iceServers || []).forEach(function (s) {
      (Array.isArray(s.urls) ? s.urls : [s.urls]).forEach(function (u) { if (u) urls.push(u); });
    });
    assert(urls.length > 0, 'no ICE server URLs returned');
    var relays = urls.filter(function (u) { return !/^stun:/i.test(u); });
    assert(relays.length === 0, 'wireless ICE must be STUN-only, found: ' + relays.join(', '));
    return urls.length + ' STUN endpoint(s), no TURN relay';
  }

  async function checkTurnix() {
    var r = await getJson('/api/turn', { method: 'POST' });
    if (r.res.status === 500 && /not configured/i.test(r.data.error || '')) {
      skip('TURNIX_API_TOKEN is not configured');
    }
    assert(r.res.ok, r.data.error || ('HTTP ' + r.res.status));
    var servers = r.data.iceServers || [];
    assert(servers.length > 0, 'no ICE servers returned by TURN provider');
    return 'region ' + (r.data.region || 'default') + ', ' + servers.length + ' ICE server(s)';
  }

  async function checkSpectatorTurn() {
    var r = await getJson('/api/spectator/turn', { method: 'POST' });
    if (r.res.status === 500 && /not configured/i.test(r.data.error || '')) {
      skip('EXPRESSTURN_USERNAME / EXPRESSTURN_PASSWORD not configured');
    }
    assert(r.res.ok, r.data.error || ('HTTP ' + r.res.status));
    var servers = r.data.iceServers || [];
    assert(servers.length > 0, 'no spectator ICE servers returned');
    return 'provider ' + (r.data.provider || '?') + ', ' + servers.length + ' credential set(s)';
  }

  async function checkSignaling(base, label) {
    var made = await getJson(base, { method: 'POST' });
    assert(made.res.ok, label + ' room creation failed: HTTP ' + made.res.status);
    var code = made.data.code;
    assert(/^[A-Z2-9]{6}$/.test(code || ''), 'invalid ' + label + ' code: ' + code);
    var wsPath = base + '/' + code + '?role=';
    var host = null;
    var join = null;
    try {
      host = await connectWS(wsPath + 'host');
      var waiting = await host.next();
      assert(waiting.type === 'waiting', 'expected waiting, got ' + JSON.stringify(waiting));

      join = await connectWS(wsPath + 'join');
      var joined = await join.next();
      assert(joined.type === 'joined', 'expected joined, got ' + JSON.stringify(joined));
      var peerJoined = await host.next();
      assert(peerJoined.type === 'peer-joined', 'host did not receive peer-joined');

      var a = randomId();
      host.send({ type: 'health-probe', probe: a });
      var atJoin = await join.next();
      assert(atJoin.probe === a, 'host -> join relay failed');

      var b = randomId();
      join.send({ type: 'health-probe', probe: b });
      var atHost = await host.next();
      assert(atHost.probe === b, 'join -> host relay failed');
      return 'code ' + code + ', bidirectional relay OK';
    } finally {
      if (host) host.close();
      if (join) join.close();
    }
  }

  function checkRoomSignaling() { return checkSignaling('/api/rooms', 'room'); }
  function checkWirelessSignaling() { return checkSignaling('/api/wireless/rooms', 'wireless'); }

  async function checkApiGuards() {
    var pre = await fetch(origin + '/api/rooms', { method: 'OPTIONS' });
    assert(pre.status === 204, 'CORS preflight returned HTTP ' + pre.status);
    assert(pre.headers.get('Access-Control-Allow-Origin') === '*', 'CORS origin header missing');

    var bad = await getJson('/api/rooms/IIIIII');
    assert(bad.res.status === 400, 'invalid room code not rejected (HTTP ' + bad.res.status + ')');

    var missing = await getJson('/no-such-route');
    assert(missing.res.status === 404, 'unknown route was not 404 (HTTP ' + missing.res.status + ')');
    return 'CORS preflight, code validation and 404 handling OK';
  }

  async function checkSpectatorFlow() {
    var made = await getJson('/api/spectator/rooms', { method: 'POST' });
    assert(made.res.ok, 'spectator room creation failed: HTTP ' + made.res.status);
    var code = made.data.code;
    var token = made.data.hostToken;
    assert(code && token, 'missing spectator code or host token');
    var base = '/api/spectator/rooms/' + code;
    var jsonHeaders = { 'Content-Type': 'application/json' };

    var joined = await getJson(base + '/join', { method: 'POST' });
    assert(joined.res.ok, 'viewer join failed: HTTP ' + joined.res.status);
    var viewerId = joined.data.viewerId;
    assert(viewerId, 'missing viewerId');

    var offerTag = randomId();
    var offer = await getJson(base + '/signal', {
      method: 'POST', headers: jsonHeaders,
      body: JSON.stringify({
        role: 'viewer', viewerId: viewerId, type: 'offer',
        description: { type: 'offer', sdp: 'v=0 health-probe ' + offerTag }
      })
    });
    assert(offer.res.ok, 'viewer signal failed: ' + (offer.data.error || offer.res.status));

    var hostPoll = await getJson(base + '/poll?role=host&token=' + encodeURIComponent(token));
    assert(hostPoll.res.ok, 'host poll failed: ' + (hostPoll.data.error || hostPoll.res.status));
    assert((hostPoll.data.messages || []).some(function (m) {
      return m.type === 'offer' && m.description && m.description.sdp.indexOf(offerTag) !== -1;
    }), 'offer was not delivered to host');

    var answerTag = randomId();
    var answer = await getJson(base + '/signal', {
      method: 'POST', headers: jsonHeaders,
      body: JSON.stringify({
        role: 'host', token: token, to: viewerId, type: 'answer',
        description: { type: 'answer', sdp: 'v=0 health-probe ' + answerTag }
      })
    });
    assert(answer.res.ok, 'host signal failed: ' + (answer.data.error || answer.res.status));

    var viewerPoll = await getJson(base + '/poll?role=viewer&viewerId=' + encodeURIComponent(viewerId));
    assert(viewerPoll.res.ok, 'viewer poll failed: ' + (viewerPoll.data.error || viewerPoll.res.status));
    assert((viewerPoll.data.messages || []).some(function (m) {
      return m.type === 'answer' && m.description && m.description.sdp.indexOf(answerTag) !== -1;
    }), 'answer was not delivered to viewer');

    await getJson(base + '/leave', {
      method: 'POST', headers: jsonHeaders,
      body: JSON.stringify({ role: 'host', token: token })
    }).catch(function () {});

    return 'code ' + code + ', offer/answer round-trip OK';
  }

  var checks = [
    { group: 'Core', name: 'Worker health endpoint', detail: 'GET /health?format=json', run: checkJsonHealth },
    { group: 'Core', name: 'Room code generation', detail: 'POST /api/rooms', run: checkRoomCodes },
    { group: 'Core', name: 'Wireless code generation', detail: 'POST /api/wireless/rooms', run: checkWirelessCodes },
    { group: 'Core', name: 'API guards', detail: 'CORS preflight + invalid code + 404 handling', run: checkApiGuards },
    { group: 'ICE & TURN', name: 'Wireless ICE configuration', detail: 'GET /api/wireless/ice', run: checkWirelessIce },
    { group: 'ICE & TURN', name: 'TURN credentials (chat / hot-seat / link)', detail: 'POST /api/turn', run: checkTurnix },
    { group: 'ICE & TURN', name: 'Spectator TURN credentials', detail: 'POST /api/spectator/turn', run: checkSpectatorTurn },
    { group: 'WebRTC signalling', name: 'Room WebSocket signalling', detail: 'POST /api/rooms + host/join WebSocket relay', run: checkRoomSignaling },
    { group: 'WebRTC signalling', name: 'Wireless WebSocket signalling', detail: 'POST /api/wireless/rooms + host/join WebSocket relay', run: checkWirelessSignaling },
    { group: 'Spectator', name: 'Spectator signalling round-trip', detail: 'create + join + signal + poll + leave', run: checkSpectatorFlow }
  ];

  function icon(kind) {
    if (kind === 'pass') return '&#10003;';
    if (kind === 'fail') return '&#10007;';
    if (kind === 'skip') return '!';
    if (kind === 'running') return '<span class="spinner"></span>';
    return '&#9679;';
  }

  function renderSkeleton() {
    els.list.innerHTML = '';
    var group = null;
    checks.forEach(function (c, i) {
      if (c.group !== group) {
        group = c.group;
        var title = document.createElement('div');
        title.className = 'group-title';
        title.textContent = group;
        els.list.appendChild(title);
      }
      var card = document.createElement('div');
      card.className = 'check pending';
      card.id = 'check-' + i;
      card.innerHTML =
        '<div class="check-icon">' + icon('pending') + '</div>' +
        '<div class="check-body">' +
          '<div class="check-top"><span class="check-name"></span><span class="check-status">Queued</span></div>' +
          '<div class="check-endpoint"></div>' +
          '<div class="check-message"></div>' +
        '</div>' +
        '<div class="check-time"></div>';
      card.querySelector('.check-name').textContent = c.name;
      card.querySelector('.check-endpoint').textContent = c.detail;
      els.list.appendChild(card);
    });
  }

  function setBadge(text, cls) {
    els.badge.className = 'badge ' + cls;
    els.badgeText.textContent = text;
  }

  function renderSummary(counts) {
    els.summary.innerHTML =
      '<div class="stat pass"><div class="n">' + counts.pass + '</div><div class="l">Passed</div></div>' +
      '<div class="stat fail"><div class="n">' + counts.fail + '</div><div class="l">Failed</div></div>' +
      '<div class="stat skip"><div class="n">' + counts.skip + '</div><div class="l">Skipped</div></div>';
    if (counts.fail > 0) setBadge('Degraded', 'bad');
    else if (counts.skip > 0) setBadge('Operational, with warnings', 'warn');
    else setBadge('All systems operational', 'good');
  }

  async function runAll() {
    if (running) return;
    running = true;
    els.runBtn.disabled = true;
    els.lastRun.textContent = 'running now';
    renderSkeleton();
    renderSummary({ pass: 0, fail: 0, skip: 0 });
    setBadge('Running checks', '');

    var counts = { pass: 0, fail: 0, skip: 0 };
    for (var i = 0; i < checks.length; i++) {
      var c = checks[i];
      var card = document.getElementById('check-' + i);
      card.className = 'check running';
      card.querySelector('.check-icon').innerHTML = icon('running');
      card.querySelector('.check-status').textContent = 'Running';
      els.progress.style.width = Math.round((i / checks.length) * 100) + '%';
      var t0 = performance.now();
      try {
        var result = await withTimeout(c.run(), 15000, 'Check timed out');
        var message = typeof result === 'string' ? result : (result && result.message) || 'OK';
        card.className = 'check pass';
        card.querySelector('.check-icon').innerHTML = icon('pass');
        card.querySelector('.check-status').textContent = 'Passed';
        card.querySelector('.check-message').textContent = message;
        counts.pass++;
      } catch (e) {
        var isSkip = e instanceof SkipError || (e && e.skipped);
        card.className = isSkip ? 'check skip' : 'check fail';
        card.querySelector('.check-icon').innerHTML = icon(isSkip ? 'skip' : 'fail');
        card.querySelector('.check-status').textContent = isSkip ? 'Skipped' : 'Failed';
        card.querySelector('.check-message').textContent = (e && e.message) ? e.message : String(e);
        if (isSkip) counts.skip++; else counts.fail++;
      }
      card.querySelector('.check-time').textContent = Math.round(performance.now() - t0) + ' ms';
      renderSummary(counts);
      els.progress.style.width = Math.round(((i + 1) / checks.length) * 100) + '%';
    }

    els.lastRun.textContent = new Date().toLocaleTimeString();
    els.runBtn.disabled = false;
    running = false;
  }

  els.runBtn.addEventListener('click', runAll);
  runAll();
})();
<\/script>
</body>
</html>`;

// src/worker.js
var CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
var TURNIX_ICE_URL = "https://turnix.io/api/v1/credentials/ice";
var TURNIX_EU_REGION = "eu-central";
var EXPRESSTURN_URLS = [
  "turn:free.expressturn.com:3478?transport=udp",
  "turn:free.expressturn.com:3478?transport=tcp"
];
var WIRELESS_STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" }
];
var CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};
function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}
__name(jsonResponse, "jsonResponse");
function buildHealthStatus(env) {
  const region = env.TURNIX_REGION || TURNIX_EU_REGION;
  return {
    ok: true,
    service: "gbaemu-rtc-worker",
    turnProvider: "turnix",
    turnRegion: region,
    turnConfigured: Boolean(env.TURNIX_API_TOKEN),
    spectatorTurnProvider: "expressturn",
    spectatorTurnConfigured: Boolean(env.EXPRESSTURN_USERNAME && env.EXPRESSTURN_PASSWORD),
    wirelessIceProvider: "stun-only-p2p",
    features: {
      wirelessSignaling: true,
      wirelessTurnRelay: false,
      roomSignaling: true,
      spectatorSignaling: true,
      spectatorTurnRelay: true
    },
    diagnostics: "/health",
    checkedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
__name(buildHealthStatus, "buildHealthStatus");
function generateRoomCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}
__name(generateRoomCode, "generateRoomCode");
function randomToken(bytesLen = 16) {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(randomToken, "randomToken");
async function handleTurnRequest(request, env) {
  if (!env.TURNIX_API_TOKEN) {
    return jsonResponse({ error: "TURNIX_API_TOKEN is not configured" }, 500);
  }
  const region = env.TURNIX_REGION || TURNIX_EU_REGION;
  const clientIp = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "";
  const headers = {
    Authorization: `Bearer ${env.TURNIX_API_TOKEN}`,
    "Content-Type": "application/json"
  };
  if (clientIp) {
    headers["X-TURN-CLIENT-IP"] = clientIp;
  }
  const turnRes = await fetch(TURNIX_ICE_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ttl: 3600,
      fixed_region: region,
      preferred_region: region
    })
  });
  const rawText = await turnRes.text();
  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = null;
  }
  if (!turnRes.ok || !parsed?.iceServers) {
    return jsonResponse(
      {
        error: parsed?.error || parsed?.message || `Turnix API error (HTTP ${turnRes.status})`
      },
      502
    );
  }
  return jsonResponse({
    region,
    iceServers: parsed.iceServers,
    expiresAt: parsed.expiresAt ?? null
  });
}
__name(handleTurnRequest, "handleTurnRequest");
function handleSpectatorTurnRequest(env) {
  const username = env.EXPRESSTURN_USERNAME;
  const password = env.EXPRESSTURN_PASSWORD;
  if (!username || !password) {
    return jsonResponse(
      { error: "EXPRESSTURN_USERNAME / EXPRESSTURN_PASSWORD is not configured" },
      500
    );
  }
  return jsonResponse({
    provider: "expressturn",
    iceServers: [
      {
        urls: EXPRESSTURN_URLS,
        username,
        credential: password
      }
    ]
  });
}
__name(handleSpectatorTurnRequest, "handleSpectatorTurnRequest");
var RoomDurableObject = class {
  static {
    __name(this, "RoomDurableObject");
  }
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.hostSocket = null;
    this.joinSocket = null;
    this.spectatorActive = false;
    this.spectatorHostToken = null;
    this.spectatorHostQueue = [];
    this.spectatorViewers = /* @__PURE__ */ new Map();
  }
  sendSocket(ws, payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
    }
  }
  pushHostSpectatorMsg(msg) {
    this.spectatorHostQueue.push(msg);
  }
  pushViewerSpectatorMsg(viewerId, msg) {
    const viewer = this.spectatorViewers.get(viewerId);
    if (viewer) viewer.queue.push(msg);
  }
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (path.endsWith("/ws")) {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket", { status: 426, headers: CORS_HEADERS });
      }
      const role = url.searchParams.get("role");
      if (role !== "host" && role !== "join") {
        return new Response("Invalid role", { status: 400, headers: CORS_HEADERS });
      }
      if (role === "host" && this.hostSocket) {
        return new Response("Host already connected", { status: 409, headers: CORS_HEADERS });
      }
      if (role === "join" && this.joinSocket) {
        return new Response("Room already has a peer", { status: 409, headers: CORS_HEADERS });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      if (role === "host") {
        this.hostSocket = server;
        this.sendSocket(server, { type: "waiting" });
        if (this.joinSocket) {
          this.sendSocket(server, { type: "peer-joined" });
        }
      } else {
        this.joinSocket = server;
        this.sendSocket(server, { type: "joined" });
        if (this.hostSocket) {
          this.sendSocket(this.hostSocket, { type: "peer-joined" });
        }
      }
      server.addEventListener("message", (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        if (data?.type === "leave") {
          server.close(1e3, "Left room");
          return;
        }
        const peer = role === "host" ? this.joinSocket : this.hostSocket;
        this.sendSocket(peer, data);
      });
      const onClose = /* @__PURE__ */ __name(() => {
        if (role === "host" && this.hostSocket === server) {
          this.hostSocket = null;
          this.sendSocket(this.joinSocket, { type: "peer-left" });
        } else if (role === "join" && this.joinSocket === server) {
          this.joinSocket = null;
          this.sendSocket(this.hostSocket, { type: "peer-left" });
        }
      }, "onClose");
      server.addEventListener("close", onClose);
      server.addEventListener("error", onClose);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (path.endsWith("/spectator/create") && request.method === "POST") {
      this.spectatorActive = true;
      this.spectatorHostToken = randomToken(16);
      this.spectatorHostQueue = [];
      this.spectatorViewers.clear();
      return jsonResponse({
        ok: true,
        hostToken: this.spectatorHostToken
      });
    }
    if (path.endsWith("/spectator/join") && request.method === "POST") {
      if (!this.spectatorActive) {
        return jsonResponse({ error: "Spectator stream is not live" }, 404);
      }
      const viewerId = randomToken(8);
      this.spectatorViewers.set(viewerId, { queue: [] });
      this.pushHostSpectatorMsg({
        type: "spectator-viewer-joined",
        viewerId
      });
      this.pushHostSpectatorMsg({
        type: "spectator-count",
        viewerCount: this.spectatorViewers.size
      });
      return jsonResponse({ viewerId });
    }
    if (path.endsWith("/spectator/signal") && request.method === "POST") {
      if (!this.spectatorActive) {
        return jsonResponse({ error: "Spectator stream is not live" }, 404);
      }
      let payload;
      try {
        payload = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
      }
      if (payload?.role === "host") {
        if (!payload.token || payload.token !== this.spectatorHostToken) {
          return jsonResponse({ error: "Unauthorized host token" }, 403);
        }
        if (!payload.to || !this.spectatorViewers.has(payload.to)) {
          return jsonResponse({ error: "Unknown viewerId" }, 404);
        }
        this.pushViewerSpectatorMsg(payload.to, {
          type: payload.type,
          description: payload.description,
          candidate: payload.candidate
        });
        return jsonResponse({ ok: true });
      }
      if (payload?.role === "viewer") {
        if (!payload.viewerId || !this.spectatorViewers.has(payload.viewerId)) {
          return jsonResponse({ error: "Unknown viewerId" }, 404);
        }
        this.pushHostSpectatorMsg({
          type: payload.type,
          viewerId: payload.viewerId,
          description: payload.description,
          candidate: payload.candidate
        });
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "Invalid signal role" }, 400);
    }
    if (path.endsWith("/spectator/poll") && request.method === "GET") {
      const role = url.searchParams.get("role");
      if (role === "host") {
        const token = url.searchParams.get("token");
        if (!this.spectatorActive) {
          return jsonResponse({ error: "Spectator room closed" }, 404);
        }
        if (!token || token !== this.spectatorHostToken) {
          return jsonResponse({ error: "Forbidden" }, 403);
        }
        const messages = this.spectatorHostQueue.splice(0, this.spectatorHostQueue.length);
        return jsonResponse({ messages });
      }
      if (role === "viewer") {
        const viewerId = url.searchParams.get("viewerId");
        if (!this.spectatorActive) {
          return jsonResponse({ error: "Spectator room closed" }, 404);
        }
        const viewer = viewerId ? this.spectatorViewers.get(viewerId) : null;
        if (!viewer) {
          return jsonResponse({ error: "Viewer session not found" }, 404);
        }
        const messages = viewer.queue.splice(0, viewer.queue.length);
        return jsonResponse({ messages });
      }
      return jsonResponse({ error: "Invalid poll role" }, 400);
    }
    if (path.endsWith("/spectator/leave") && request.method === "POST") {
      let payload = {};
      try {
        payload = await request.json();
      } catch {
        payload = {};
      }
      if (payload?.role === "host") {
        if (payload.token && payload.token === this.spectatorHostToken) {
          for (const viewer of this.spectatorViewers.values()) {
            viewer.queue.push({ type: "spectator-ended" });
          }
          this.spectatorActive = false;
          this.spectatorHostToken = null;
          this.spectatorHostQueue = [];
        }
        return jsonResponse({ ok: true });
      }
      if (payload?.role === "viewer" && payload.viewerId) {
        if (this.spectatorViewers.delete(payload.viewerId)) {
          this.pushHostSpectatorMsg({
            type: "spectator-viewer-left",
            viewerId: payload.viewerId
          });
          this.pushHostSpectatorMsg({
            type: "spectator-count",
            viewerCount: this.spectatorViewers.size
          });
        }
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ ok: true });
    }
    return new Response("Not found", { status: 404, headers: CORS_HEADERS });
  }
};
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (path === "/health" && request.method === "GET") {
      const accept = request.headers.get("Accept") || "";
      const wantsJson = url.searchParams.get("format") === "json" || accept.includes("application/json") && !accept.includes("text/html");
      if (wantsJson) {
        return jsonResponse(buildHealthStatus(env), 200, {
          "Cache-Control": "no-store"
        });
      }
      return new Response(HEALTH_PAGE_HTML, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }
    if (path === "/api/turn" && request.method === "POST") {
      return handleTurnRequest(request, env);
    }
    if (path === "/api/wireless/ice" && request.method === "GET") {
      return jsonResponse({ provider: "stun-only-p2p", iceServers: WIRELESS_STUN_SERVERS });
    }
    if (path === "/api/wireless/rooms" && request.method === "POST") {
      return jsonResponse({ code: generateRoomCode() });
    }
    const wirelessRoomMatch = path.match(/^\/api\/wireless\/rooms\/([A-Z2-9]{6})$/i);
    if (wirelessRoomMatch) {
      const code = wirelessRoomMatch[1].toUpperCase();
      if (!CODE_REGEX.test(code)) {
        return jsonResponse({ error: "Invalid wireless room code" }, 400);
      }
      const id = env.ROOMS.idFromName(`wireless:room:${code}`);
      const stub = env.ROOMS.get(id);
      const doUrl = new URL(request.url);
      doUrl.pathname = `/wireless/${code}/ws`;
      return stub.fetch(new Request(doUrl.toString(), request));
    }
    if (path === "/api/spectator/turn" && request.method === "POST") {
      return handleSpectatorTurnRequest(env);
    }
    if (path === "/api/rooms" && request.method === "POST") {
      const code = generateRoomCode();
      return jsonResponse({ code });
    }
    const roomWsMatch = path.match(/^\/api\/rooms\/([A-Z2-9]{6})$/i);
    if (roomWsMatch) {
      const code = roomWsMatch[1].toUpperCase();
      if (!CODE_REGEX.test(code)) {
        return jsonResponse({ error: "Invalid room code" }, 400);
      }
      const id = env.ROOMS.idFromName(`room:${code}`);
      const stub = env.ROOMS.get(id);
      const doUrl = new URL(request.url);
      doUrl.pathname = `/room/${code}/ws`;
      return stub.fetch(new Request(doUrl.toString(), request));
    }
    if (path === "/api/spectator/rooms" && request.method === "POST") {
      const code = generateRoomCode();
      const id = env.ROOMS.idFromName(`room:${code}`);
      const stub = env.ROOMS.get(id);
      const res = await stub.fetch(
        new Request(`${url.origin}/room/${code}/spectator/create`, { method: "POST" })
      );
      const data = await res.json();
      if (!res.ok) return jsonResponse(data, res.status);
      return jsonResponse({ code, hostToken: data.hostToken });
    }
    const specMatch = path.match(/^\/api\/spectator\/rooms\/([A-Z2-9]{6})\/(join|signal|poll|leave)$/i);
    if (specMatch) {
      const code = specMatch[1].toUpperCase();
      const action = specMatch[2].toLowerCase();
      if (!CODE_REGEX.test(code)) {
        return jsonResponse({ error: "Invalid spectator code" }, 400);
      }
      const id = env.ROOMS.idFromName(`room:${code}`);
      const stub = env.ROOMS.get(id);
      const doUrl = new URL(request.url);
      doUrl.pathname = `/room/${code}/spectator/${action}`;
      return stub.fetch(new Request(doUrl.toString(), request));
    }
    return jsonResponse({ error: "Not found" }, 404);
  }
};
export {
  RoomDurableObject as Room,
  RoomDurableObject,
  worker_default as default
};
//# sourceMappingURL=worker.js.map

