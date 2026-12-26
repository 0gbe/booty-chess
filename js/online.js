/* Booty Chess — online high scores + Ethereum whitelist collector (same LootLocker mechanism as Booty Invader),
   plus online friend matches / tournament rooms over PeerJS WebRTC. */
(function () {
  "use strict";
  var CFG = window.BC_CONFIG || {};
  var WL_SCORE = CFG.whitelistScore || 10000;
  var ETH_RE = /^0x[a-fA-F0-9]{40}$/;
  var HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
  var HS_KEY = "bootyChessScores_v1";
  var WL_KEY = "bootyChessWhitelist_v1";
  var HANDLE_KEY = "bootyChessHandle_v1";
  var PID_KEY = "bootyChessPid_v1";
  var MODE_LABEL = { 0: "-", 1: "ROOKIE", 2: "CLUB", 3: "MASTER", 4: "GM", 5: "FRIEND", 6: "CUP" };

  function $(id) { return document.getElementById(id); }
  function cfg() {
    var c = window.BC_CONFIG;
    if (!c || !c.lootlockerDomain || !c.gameKey || !c.boards || !c.boards.scores) return null;
    if (/[?&]nonet\b/.test(location.search)) return null;
    if (!/^https?:$/.test(location.protocol)) return null;
    return c;
  }
  function cleanHandle(h) {
    h = String(h || "").trim().replace(/^@+/, "");
    return HANDLE_RE.test(h) ? h : "";
  }
  function storedHandle() { try { return cleanHandle(localStorage.getItem(HANDLE_KEY) || ""); } catch (e) { return ""; } }
  function saveHandle(h) { h = cleanHandle(h); if (!h) return; try { localStorage.setItem(HANDLE_KEY, h); } catch (e) {} }
  function loadJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : fallback; } catch (e) { return fallback; }
  }
  function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  function localScores() { return loadJSON(HS_KEY, []); }
  function addLocalScore(entry) {
    var list = localScores();
    list.push(entry);
    list.sort(function (a, b) { return b.score - a.score; });
    saveJSON(HS_KEY, list.slice(0, 50));
  }
  function localWL() { return loadJSON(WL_KEY, []); }
  function addLocalWL(entry) {
    var list = localWL();
    var key = entry.address.toLowerCase();
    var found = false;
    list = list.map(function (e) {
      if (String(e.address || "").toLowerCase() === key) { found = true; return entry.score >= (e.score || 0) ? entry : e; }
      return e;
    });
    if (!found) list.push(entry);
    saveJSON(WL_KEY, list);
  }
  function dedupeWL(rows) {
    var map = {};
    rows.forEach(function (r) {
      if (!r || !ETH_RE.test(r.address || "")) return;
      var k = r.address.toLowerCase();
      if (!map[k] || (r.score || 0) > (map[k].score || 0)) map[k] = { address: r.address, handle: cleanHandle(r.handle), score: r.score | 0, wave: r.wave | 0 };
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.score - a.score; });
  }

  var NET = { sess: null, ok: null };
  function base() { return cfg().lootlockerDomain.replace(/\/*$/, "/"); }
  function fetchJSON(url, opts) {
    var ms = (cfg() && cfg().timeoutMs) || 8000;
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) {} }, ms);
    return fetch(url, Object.assign({}, opts, ctl ? { signal: ctl.signal } : {})).then(function (r) {
      return r.text().then(function (t) {
        clearTimeout(timer);
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) throw Object.assign(new Error("http " + r.status), { status: r.status });
        return j;
      });
    });
  }
  function pid() {
    try {
      var p = localStorage.getItem(PID_KEY);
      if (!p) { p = "bc-" + Math.random().toString(16).slice(2) + Date.now().toString(16); localStorage.setItem(PID_KEY, p); }
      return p;
    } catch (e) { return "bc-anon"; }
  }
  function guestLogin(identifier) {
    var c = cfg();
    return fetchJSON(base() + "game/v2/session/guest", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game_key: c.gameKey, game_version: c.gameVersion || "1.0.0", player_identifier: identifier })
    }).then(function (j) {
      if (!j || !j.session_token) throw new Error("session");
      return { token: j.session_token, pid: String(j.player_id) };
    });
  }
  function session() {
    if (NET.sess) return Promise.resolve(NET.sess);
    if (!NET.sessP) {
      NET.sessP = guestLogin(pid()).then(function (s) { NET.sess = s; return s; }, function (e) { NET.sessP = null; throw e; });
    }
    return NET.sessP;
  }
  function wlIdentifier(address) { return "bcwl_" + String(address || "").trim().toLowerCase(); }
  function wlSession(address) {
    var id = wlIdentifier(address);
    NET.wl = NET.wl || {};
    if (NET.wl[id]) return Promise.resolve(NET.wl[id]);
    return guestLogin(id).then(function (s) { NET.wl[id] = s; return s; });
  }
  function call(sessP, method, path, body) {
    return sessP.then(function (s) {
      return fetchJSON(base() + path, {
        method: method,
        headers: { "Content-Type": "application/json", "x-session-token": s.token },
        body: body ? JSON.stringify(body) : undefined
      });
    });
  }
  function api(method, path, body) { return call(session(), method, path, body); }
  function setName(name, sessP) { return call(sessP || session(), "PATCH", "game/player/name", { name: name }); }

  var NAME_MAX = 64;
  function wlName(entry) {
    var addr = String(entry.address || "").trim();
    var handle = cleanHandle(entry.handle);
    var wave = String(entry.wave | 0);
    var full = addr + "|" + handle + "|" + wave;
    if (full.length <= NAME_MAX) return full;
    var noWave = addr + "|" + handle;
    if (handle && noWave.length <= NAME_MAX) return noWave;
    return addr;
  }
  function parseScoreName(raw) {
    var t = String(raw || "");
    var m = t.match(/^@?([A-Za-z0-9_]{1,15})(?:\|w(\d+))?$/);
    if (m) return { handle: m[1], wave: m[2] ? parseInt(m[2], 10) : 0 };
    return { handle: cleanHandle(t) || "anon", wave: 0 };
  }
  function parseWLName(raw) {
    var t = String(raw || "");
    var m = t.match(/^(0x[a-fA-F0-9]{40})(?:\|([A-Za-z0-9_]{0,15}))?(?:\|(\d+))?$/);
    if (!m) return null;
    return { address: m[1], handle: m[2] || "", wave: m[3] ? parseInt(m[3], 10) : 0 };
  }

  function fetchOnlineScores() {
    var c = cfg();
    if (!c) return Promise.resolve(null);
    return api("GET", "game/leaderboards/" + c.boards.scores + "/list?count=50").then(function (j) {
      NET.ok = true;
      var items = j && Array.isArray(j.items) ? j.items : [];
      return items.map(function (it) {
        var pl = it.player || {};
        var parsed = parseScoreName(pl.name || it.metadata || "");
        return { handle: parsed.handle, score: Math.floor(Number(it.score) || 0), wave: parsed.wave };
      }).sort(function (a, b) { return b.score - a.score; });
    }).catch(function () { NET.ok = false; return null; });
  }
  function submitOnlineScore(handle, score, wave) {
    var c = cfg();
    if (!c) return Promise.resolve(false);
    var name = (handle || "anon") + "|w" + (wave | 0);
    return setName(name).then(function () { return session(); }).then(function (s) {
      return api("POST", "game/leaderboards/" + c.boards.scores + "/submit", { score: score, member_id: s.pid });
    }).then(function () { NET.ok = true; return true; }).catch(function () { NET.ok = false; return false; });
  }
  function fetchOnlineWL() {
    var c = cfg();
    if (!c || !c.boards.whitelist) return Promise.resolve(null);
    return api("GET", "game/leaderboards/" + c.boards.whitelist + "/list?count=200").then(function (j) {
      var items = j && Array.isArray(j.items) ? j.items : [];
      var rows = [];
      items.forEach(function (it) {
        var pl = it.player || {};
        var parsed = parseWLName(pl.name || "") || parseWLName(it.metadata || "");
        if (parsed) rows.push({ address: parsed.address, handle: parsed.handle, score: Math.floor(Number(it.score) || 0), wave: parsed.wave });
      });
      return dedupeWL(rows);
    }).catch(function () { return null; });
  }
  function submitOnlineWL(entry) {
    var c = cfg();
    if (!c || !c.boards.whitelist) return Promise.resolve(false);
    if (!ETH_RE.test(String(entry.address || "").trim())) return Promise.resolve(false);
    var name = wlName(entry);
    var sessP = wlSession(entry.address);
    return setName(name, sessP).then(function () { return sessP; }).then(function (s) {
      return call(Promise.resolve(s), "POST", "game/leaderboards/" + c.boards.whitelist + "/submit", { score: entry.score, member_id: s.pid });
    }).then(function () { return true; }).catch(function () { return false; });
  }

  var lastRun = { score: 0, wave: 0 };
  var exportRows = [];

  function currentModeCode() {
    var M = window.BC && BC.state();
    if (!M) return 0;
    if (M.ctx && M.ctx.tournament) return 6;
    if (M.mode === "ai") return { rookie: 1, club: 2, master: 3, grandmaster: 4 }[M.level] || 2;
    return 5;
  }

  function renderScores(rows, src) {
    var ol = $("scoresList");
    ol.innerHTML = "";
    if (!rows.length) {
      var li = document.createElement("li");
      li.textContent = "NO SCORES YET. BE THE FIRST.";
      li.className = "empty";
      ol.appendChild(li);
    }
    rows.slice(0, 20).forEach(function (r, i) {
      var li = document.createElement("li");
      var cells = [String(i + 1), "@" + (r.handle || "anon"), String(r.score), MODE_LABEL[r.wave] || "-", (r.score >= WL_SCORE ? "🏆" : "")];
      cells.forEach(function (txt, idx) {
        var sp = document.createElement("span");
        if (idx === 2) { var b = document.createElement("b"); b.textContent = txt; sp.appendChild(b); }
        else sp.textContent = txt;
        li.appendChild(sp);
      });
      ol.appendChild(li);
    });
    $("scoresStatus").textContent = src === "online" ? "ONLINE" : (cfg() ? "OFFLINE — LOCAL SCORES" : "LOCAL SCORES — ONLINE BOARD NOT SET UP YET");
  }

  function openScores() {
    $("scoresScreen").hidden = false;
    $("scoresStatus").textContent = cfg() ? "CONNECTING…" : "LOCAL SCORES";
    fetchOnlineScores().then(function (rows) {
      if (rows) renderScores(rows, "online");
      else renderScores(localScores().map(function (r) { return { handle: r.handle, score: r.score, wave: r.wave }; }), "local");
    });
  }
  function closeScores() { $("scoresScreen").hidden = true; }

  function renderExport(rows, note) {
    exportRows = dedupeWL(rows);
    $("wlCount").textContent = String(exportRows.length);
    var tb = $("wlTable").querySelector("tbody");
    tb.innerHTML = "";
    exportRows.forEach(function (r) {
      var tr = document.createElement("tr");
      [r.address, r.handle ? "@" + r.handle : "—", String(r.score), MODE_LABEL[r.wave] || "-"].forEach(function (txt) {
        var td = document.createElement("td"); td.textContent = txt; tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    $("wlExportStatus").textContent = note;
  }
  function openExport() {
    $("wlExportScreen").hidden = false;
    $("scoresScreen").hidden = true;
    $("wlExportStatus").textContent = "LOADING…";
    fetchOnlineWL().then(function (rows) {
      var local = localWL();
      if (rows) renderExport(rows.concat(local), "ONLINE WHITELIST");
      else renderExport(local, cfg() ? "OFFLINE — SHOWING THIS DEVICE" : "LOCAL WHITELIST — online store not configured");
    });
  }
  function closeExport() {
    $("wlExportScreen").hidden = true;
    if (location.hash === "#whitelist") history.replaceState(null, "", location.pathname + location.search);
  }

  function onGameOver() {
    lastRun = { score: window.BC ? BC.total() : 0, wave: currentModeCode() };
    var h = storedHandle();
    $("hsHandle").value = h ? "@" + h : "";
    $("hsStatus").textContent = "";
    var panel = $("wlPanel");
    var ok = lastRun.score >= WL_SCORE;
    panel.hidden = !ok;
    if (ok) {
      $("wlHandle").value = h ? "@" + h : "";
      $("wlStatus").textContent = "";
    }
  }
  window.BCOnlineHook = onGameOver;

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    ta.remove();
  }

  function bindScores() {
    $("howWl").textContent = WL_SCORE.toLocaleString("en-US");
    $("btnScores").addEventListener("click", openScores);
    $("btnOverScores").addEventListener("click", openScores);
    $("btnScoresClose").addEventListener("click", closeScores);
    $("btnWlExport").addEventListener("click", openExport);
    $("btnWlClose").addEventListener("click", closeExport);

    $("btnSubmitScore").addEventListener("click", function () {
      var handle = cleanHandle($("hsHandle").value);
      if ($("hsHandle").value.trim() && !handle) { $("hsStatus").textContent = "HANDLE MUST BE 1–15 LETTERS, NUMBERS OR _"; return; }
      if (handle) saveHandle(handle);
      lastRun.score = BC.total();
      var entry = { handle: handle || "anon", score: lastRun.score, wave: lastRun.wave, t: Date.now() };
      addLocalScore(entry);
      $("hsStatus").textContent = "SAVING…";
      submitOnlineScore(entry.handle, entry.score, entry.wave).then(function (ok) {
        $("hsStatus").textContent = ok ? "SCORE SUBMITTED ONLINE" : "SAVED ON THIS DEVICE";
      });
    });

    $("btnWlSubmit").addEventListener("click", function () {
      var addr = $("wlEth").value.trim();
      if (!ETH_RE.test(addr)) { $("wlStatus").textContent = "ENTER A VALID PUBLIC 0x ADDRESS (40 HEX CHARACTERS)"; return; }
      var handle = cleanHandle($("wlHandle").value || $("hsHandle").value);
      if (handle) saveHandle(handle);
      var entry = { address: addr, handle: handle, score: BC.total(), wave: lastRun.wave };
      addLocalWL(entry);
      $("wlStatus").textContent = "SAVING…";
      submitOnlineWL(entry).then(function (ok) {
        $("wlStatus").textContent = ok ? "WHITELIST SPOT LOCKED IN ONLINE" : "SPOT SAVED ON THIS DEVICE";
      });
    });

    $("btnCopyAll").addEventListener("click", function () {
      var text = exportRows.map(function (r) { return r.address; }).join("\n");
      function done() { $("wlExportStatus").textContent = "COPIED " + exportRows.length + " ADDRESSES"; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
      else { fallbackCopy(text); done(); }
    });
    $("btnCsv").addEventListener("click", function () {
      var lines = ["address,handle,score,mode"].concat(exportRows.map(function (r) {
        return [r.address, r.handle || "", r.score, MODE_LABEL[r.wave] || ""].join(",");
      }));
      var blob = new Blob([lines.join("\n")], { type: "text/csv" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "theb00tyspace-chess-whitelist.csv";
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    function hash() { if (location.hash === "#whitelist") openExport(); }
    window.addEventListener("hashchange", hash);
    hash();
  }

  /* ================= ONLINE FRIEND MATCHES (PeerJS) ================= */
  function TP(T, id) { for (var i = 0; i < T.players.length; i++) if (T.players[i].id === id) return T.players[i]; return null; }
  var PEER_SRC = "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js";
  var PREFIX = CFG.peerPrefix || "bootychess-v1-";
  var O = { peer: null, conns: {}, host: false, code: "", kind: "1v1", name: "Player", size: 8, guests: [], started: false, myColor: 0, oppName: "" };

  function setStatus(t) { $("onlineStatus").textContent = t; }
  function loadPeer() {
    if (window.Peer) return Promise.resolve(window.Peer);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = PEER_SRC;
      s.onload = function () { window.Peer ? resolve(window.Peer) : reject(new Error("peer")); };
      s.onerror = function () { reject(new Error("load")); };
      document.head.appendChild(s);
      setTimeout(function () { if (!window.Peer) reject(new Error("timeout")); }, 10000);
    });
  }
  function code() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }
  function myName() { return ($("onName").value.trim() || "Player").slice(0, 16); }
  function send(conn, msg) { try { if (conn && conn.open) conn.send(msg); } catch (e) {} }
  function broadcast(msg) { Object.keys(O.conns).forEach(function (k) { send(O.conns[k], msg); }); }

  function destroyPeer() {
    try { if (O.peer) O.peer.destroy(); } catch (e) {}
    O.peer = null; O.conns = {}; O.guests = []; O.started = false;
  }

  function showRoom(info) {
    $("roomBox").hidden = false;
    $("roomCode").textContent = O.code;
    $("roomInfo").textContent = info || "";
    renderRoomPlayers();
  }
  function renderRoomPlayers() {
    var box = $("roomPlayers");
    box.innerHTML = "";
    var names = [O.name + " (host)"].concat(O.guests.map(function (g) { return g.name; }));
    names.forEach(function (n) { var s = document.createElement("span"); s.className = "pl"; s.textContent = "🌐 " + n; box.appendChild(s); });
  }

  function createRoom(kind) {
    destroyPeer();
    O.host = true; O.kind = kind; O.name = myName(); O.code = code();
    setStatus("CONNECTING TO ONLINE SERVICE…");
    loadPeer().then(function (Peer) {
      var peer = new Peer(PREFIX + O.code);
      O.peer = peer;
      peer.on("open", function () {
        setStatus("ROOM OPEN — SHARE THE CODE");
        showRoom(kind === "tourney" ? "Friends join with this code. Empty slots are filled with AI." : "Waiting for a friend to join…");
        $("roomHostOpts").hidden = kind !== "tourney";
      });
      peer.on("connection", function (conn) { hostConnection(conn); });
      peer.on("error", function (err) {
        var t = String(err && err.type || err);
        if (t === "unavailable-id") { createRoom(kind); return; }
        setStatus("ONLINE UNAVAILABLE (" + t.toUpperCase() + ") — USE PASS & PLAY");
      });
      peer.on("disconnected", function () { setStatus("DISCONNECTED FROM ONLINE SERVICE"); });
    }, function () { setStatus("COULD NOT LOAD ONLINE PLAY — USE PASS & PLAY"); });
  }

  function hostConnection(conn) {
    conn.on("open", function () { O.conns[conn.peer] = conn; });
    conn.on("data", function (msg) { hostMessage(conn, msg || {}); });
    conn.on("close", function () {
      delete O.conns[conn.peer];
      O.guests = O.guests.filter(function (g) { return g.peer !== conn.peer; });
      renderRoomPlayers();
      var T = BC.tournament();
      if (T && T.online) {
        T.players.forEach(function (p) { if (p.peer === conn.peer) p.connected = false; });
        $("bStatus").textContent = "A PLAYER DISCONNECTED — THEIR MATCH CAN BE PLAYED AS PASS & PLAY ON THE HOST";
      } else if (O.started) {
        $("netLine").textContent = "OPPONENT DISCONNECTED — GAME CAN CONTINUE AS PASS & PLAY";
        var M = BC.state();
        if (M && M.mode === "online") M.players.forEach(function (p) { if (p.kind === "remote") p.kind = "human"; });
      }
    });
  }

  function hostMessage(conn, msg) {
    if (msg.t === "hello") {
      var nm = String(msg.name || "Friend").slice(0, 16);
      if (O.kind === "1v1") {
        if (O.started) { send(conn, { t: "full" }); return; }
        O.started = true;
        O.guests = [{ peer: conn.peer, name: nm }];
        renderRoomPlayers();
        var hostWhite = Math.random() < 0.5;
        O.myColor = hostWhite ? 0 : 1;
        send(conn, { t: "start1v1", color: hostWhite ? 1 : 0, opp: O.name, you: nm });
        start1v1(O.myColor, O.name, nm, false);
      } else {
        if (O.started) { send(conn, { t: "full" }); return; }
        if (O.guests.length + 1 >= 32) { send(conn, { t: "full" }); return; }
        O.guests.push({ peer: conn.peer, name: nm });
        renderRoomPlayers();
        send(conn, { t: "lobby", host: O.name, players: [O.name].concat(O.guests.map(function (g) { return g.name; })) });
        broadcastLobby();
      }
      return;
    }
    var M = BC.state();
    var T = BC.tournament();
    if (msg.t === "move") {
      if (!M || M.over) return;
      // only accept if it's the remote side's turn
      if (M.players[M.g.turn].kind !== "remote") return;
      if (T && T.online && M.ctx) {
        var pid = M.players[M.g.turn].id;
        var pl = TP(T, pid);
        if (!pl || pl.peer !== conn.peer) return;
      }
      if (BC.applyRemoteUci(String(msg.uci || ""))) relayMove(conn, msg);
      return;
    }
    if (msg.t === "resign") {
      if (M && !M.over && M.mode === "online") {
        var rc = remoteColorFor(conn);
        if (rc >= 0) BC.endMatch(rc === 0 ? "b" : "w", "resignation");
      }
      return;
    }
    if (msg.t === "draw") {
      if (M && !M.over) {
        $("netLine").textContent = "OPPONENT OFFERS A DRAW";
        if (window.confirm("Your opponent offers a draw. Accept?")) { BC.endMatch("draw", "agreement"); broadcast({ t: "drawok" }); }
        else send(conn, { t: "drawno" });
      }
      return;
    }
    if (msg.t === "result") {
      // guest reports finished tournament match (guest vs AI)
      if (T && T.online && T.isHost && msg.ctx) {
        var mt = T.rounds[msg.ctx.r] && T.rounds[msg.ctx.r][msg.ctx.m];
        if (mt && mt.winner == null && mt.a === msg.ctx.a && mt.b === msg.ctx.b) {
          var wc = msg.result === "draw" ? (Math.random() < 0.5 ? 0 : 1) : msg.result === "w" ? 0 : 1;
          BC.advance(msg.ctx.r, msg.ctx.m, wc === 0 ? mt.a : mt.b, String(msg.reason || ""), "1");
          BC.awardPlacement();
          broadcastTournament();
        }
      }
      return;
    }
    if (msg.t === "ready") {
      // guest asks to start their match
      return;
    }
  }

  function remoteColorFor(conn) {
    var M = BC.state();
    if (!M) return -1;
    var T = BC.tournament();
    for (var c = 0; c < 2; c++) {
      if (M.players[c].kind === "remote") {
        if (!T || !T.online) return c;
        var pl = TP(T, M.players[c].id);
        if (pl && pl.peer === conn.peer) return c;
      }
    }
    return -1;
  }

  function relayMove(from, msg) {
    // host relays moves to the other participant in a remote-vs-remote match
    var M = BC.state();
    if (!M) return;
    Object.keys(O.conns).forEach(function (k) {
      if (O.conns[k] !== from) send(O.conns[k], { t: "move", uci: msg.uci, relay: true });
    });
  }

  function start1v1(myColor, me, opp, guest) {
    var players = [{ name: "", kind: "human" }, { name: "", kind: "human" }];
    players[myColor] = { name: me, kind: "human" };
    players[myColor ^ 1] = { name: opp, kind: "remote" };
    BC.newMatch({ mode: "online", players: players, humanColor: myColor });
    $("netLine").textContent = "ONLINE · CONNECTED · YOU PLAY " + (myColor === 0 ? "PEACH" : "PLUM");
  }

  function joinRoom() {
    var c = $("joinCode").value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,6}$/.test(c)) { setStatus("ENTER THE ROOM CODE"); return; }
    destroyPeer();
    O.host = false; O.name = myName(); O.code = c;
    setStatus("CONNECTING…");
    loadPeer().then(function (Peer) {
      var peer = new Peer();
      O.peer = peer;
      peer.on("open", function () {
        var conn = peer.connect(PREFIX + c, { reliable: true });
        O.conn = conn;
        var timer = setTimeout(function () { if (!conn.open) setStatus("COULD NOT FIND ROOM " + c + " — CHECK THE CODE OR USE PASS & PLAY"); }, 12000);
        conn.on("open", function () { clearTimeout(timer); setStatus("CONNECTED — WAITING FOR HOST"); send(conn, { t: "hello", name: O.name }); });
        conn.on("data", function (msg) { guestMessage(msg || {}); });
        conn.on("close", function () {
          $("netLine").textContent = "HOST DISCONNECTED";
          setStatus("HOST DISCONNECTED — USE PASS & PLAY");
          var M = BC.state();
          if (M && M.mode === "online" && !M.over) M.players.forEach(function (p) { if (p.kind === "remote") p.kind = "human"; });
        });
        conn.on("error", function () { setStatus("CONNECTION ERROR — USE PASS & PLAY"); });
      });
      peer.on("error", function (err) {
        var t = String(err && err.type || err);
        setStatus(t === "peer-unavailable" ? "ROOM " + c + " NOT FOUND — USE PASS & PLAY" : "ONLINE UNAVAILABLE (" + t.toUpperCase() + ") — USE PASS & PLAY");
      });
    }, function () { setStatus("COULD NOT LOAD ONLINE PLAY — USE PASS & PLAY"); });
  }

  function guestMessage(msg) {
    var M = BC.state();
    if (msg.t === "full") { setStatus("ROOM IS FULL OR ALREADY STARTED"); return; }
    if (msg.t === "start1v1") {
      O.started = true; O.kind = "1v1";
      start1v1(msg.color, msg.you, msg.opp, true);
      return;
    }
    if (msg.t === "lobby") {
      setStatus("IN LOBBY — WAITING FOR HOST TO START");
      showRoom("Host: " + msg.host);
      var box = $("roomPlayers"); box.innerHTML = "";
      (msg.players || []).forEach(function (n) { var s = document.createElement("span"); s.className = "pl"; s.textContent = "🌐 " + n; box.appendChild(s); });
      return;
    }
    if (msg.t === "tournament") {
      var T = msg.data;
      T.online = true; T.isHost = false; T.myId = msg.myId;
      BC.setTournament(T);
      $("overScreen").hidden = true;
      if (!(M && M.ctx && M.ctx.tournament && !M.over && BC.state() && $("gameScreen").hidden === false && M.ctx.r === liveR(T) )) BC.renderBracket();
      else BC.renderBracket();
      return;
    }
    if (msg.t === "match") {
      guestStartMatch(msg);
      return;
    }
    if (msg.t === "move") {
      if (M && !M.over) BC.applyRemoteUci(String(msg.uci || ""));
      return;
    }
    if (msg.t === "resign") {
      if (M && !M.over) BC.endMatch(M.humanColor === 0 ? "w" : "b", "resignation");
      return;
    }
    if (msg.t === "draw") {
      if (M && !M.over) {
        if (window.confirm("Your opponent offers a draw. Accept?")) { send(O.conn, { t: "drawaccept" }); BC.endMatch("draw", "agreement"); }
        else send(O.conn, { t: "drawno" });
      }
      return;
    }
    if (msg.t === "drawok") { if (M && !M.over) BC.endMatch("draw", "agreement"); return; }
    if (msg.t === "drawno") { $("netLine").textContent = "DRAW OFFER DECLINED"; return; }
    if (msg.t === "end") {
      if (M && !M.over) BC.endMatch(msg.result, msg.reason || "");
      return;
    }
  }
  function liveR() { return -99; }

  function guestStartMatch(msg) {
    var T = BC.tournament();
    if (!T) return;
    var pa = TP(T, msg.a), pb = TP(T, msg.b);
    var players = [pa, pb].map(function (p) {
      var kind = p.id === T.myId ? "human" : p.kind === "ai" ? "ai" : "remote";
      return { name: p.name, kind: kind, level: p.level || T.level, id: p.id };
    });
    var myColor = pa.id === T.myId ? 0 : 1;
    BC.newMatch({ mode: "online", level: T.level, players: players, humanColor: myColor, ctx: { tournament: true, r: msg.r, m: msg.m, a: msg.a, b: msg.b } });
    $("netLine").textContent = "ONLINE TOURNAMENT MATCH";
  }

  function broadcastLobby() {
    broadcast({ t: "lobby", host: O.name, players: [O.name].concat(O.guests.map(function (g) { return g.name; })) });
  }

  function publicTournament(T) {
    var copy = JSON.parse(JSON.stringify(T));
    copy.players.forEach(function (p) { delete p.peer; });
    return copy;
  }
  function broadcastTournament() {
    var T = BC.tournament();
    if (!T || !T.online || !T.isHost) return;
    O.guests.forEach(function (g) {
      var conn = O.conns[g.peer];
      var p = T.players.filter(function (x) { return x.peer === g.peer; })[0];
      send(conn, { t: "tournament", data: publicTournament(T), myId: p ? p.id : -1 });
    });
    BC.renderBracket();
  }

  function hostStartTournament() {
    O.started = true;
    var players = [{ name: O.name, kind: "human", host: true }].concat(O.guests.map(function (g) { return { name: g.name, kind: "remote", peer: g.peer }; }));
    var T = BC.createTournament({ name: "Online Booty Cup", size: O.size, level: "club", players: players, online: true });
    T.online = true; T.isHost = true; T.myId = T.players.filter(function (p) { return p.host; })[0].id;
    // map peers
    T.players.forEach(function (p) {
      var g = O.guests.filter(function (x) { return x.name === p.name && p.kind === "remote"; })[0];
      if (g) p.peer = g.peer;
    });
    broadcastTournament();
  }

  function hostStartMatch(nx) {
    var T = BC.tournament();
    var mt = T.rounds[nx.r][nx.m];
    var pa = TP(T, mt.a), pb = TP(T, mt.b);
    [pa, pb].forEach(function (p) {
      if (p.kind === "remote" && p.peer && O.conns[p.peer]) send(O.conns[p.peer], { t: "match", r: nx.r, m: nx.m, a: mt.a, b: mt.b });
    });
    var hostIn = pa.kind === "human" || pb.kind === "human";
    var bothAI = pa.kind === "ai" && pb.kind === "ai";
    if (hostIn || bothAI) BC.startTournamentMatch(nx.r, nx.m);
    else {
      T.live = { r: nx.r, m: nx.m };
      $("bStatus").textContent = "MATCH IN PROGRESS ONLINE: " + pa.name.toUpperCase() + " VS " + pb.name.toUpperCase();
      // if a remote player is gone, host plays it locally
      if ((pa.kind === "remote" && !O.conns[pa.peer]) || (pb.kind === "remote" && !O.conns[pb.peer])) {
        [pa, pb].forEach(function (p) { if (p.kind === "remote" && !O.conns[p.peer]) p.kind = "human"; });
        BC.startTournamentMatch(nx.r, nx.m);
      }
    }
  }

  function bindOnline() {
    $("btnOnline").addEventListener("click", function () { BC.showPage("onlineScreen"); });
    $("btnOnlineBack").addEventListener("click", function () { destroyPeer(); BC.showPage("titleScreen"); });
    $("btnOnlinePass").addEventListener("click", function () { $("btnPass").click(); });
    $("btnCreateRoom").addEventListener("click", function () { createRoom("1v1"); });
    $("btnCreateTRoom").addEventListener("click", function () { createRoom("tourney"); });
    $("btnJoinRoom").addEventListener("click", joinRoom);
    $("segTSize").addEventListener("click", function (e) {
      var b = e.target.closest(".segbtn"); if (!b) return;
      Array.prototype.forEach.call($("segTSize").querySelectorAll(".segbtn"), function (x) { x.classList.toggle("on", x === b); });
      O.size = parseInt(b.dataset.size, 10);
    });
    $("btnRoomStart").addEventListener("click", hostStartTournament);
    $("btnCopyCode").addEventListener("click", function () {
      var t = O.code;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { setStatus("CODE COPIED"); }, function () { fallbackCopy(t); });
      else fallbackCopy(t);
    });
  }

  function guestSend(msg) { send(O.conn, msg); }

  window.BCNet = {
    sendMove: function (uci) {
      var M = BC.state();
      if (!M) return;
      if (O.host) {
        // send to remote participants
        var T = BC.tournament();
        if (T && T.online && M.ctx) {
          [M.ctx.a, M.ctx.b].forEach(function (id) {
            var p = TP(T, id);
            if (p && p.peer && O.conns[p.peer]) send(O.conns[p.peer], { t: "move", uci: uci });
          });
        } else broadcast({ t: "move", uci: uci });
      } else guestSend({ t: "move", uci: uci });
    },
    sendResign: function () {
      var M = BC.state();
      if (O.host) broadcast({ t: "resign" }); else guestSend({ t: "resign" });
    },
    sendDrawOffer: function () { if (O.host) broadcast({ t: "draw" }); else guestSend({ t: "draw" }); },
    onLocalGameEnd: function (result, reason) {
      var M = BC.state();
      var T = BC.tournament();
      if (T && T.online) {
        if (T.isHost) {
          // tell remote participants the game ended if it ended by resign/draw locally
          broadcast({ t: "end", result: result, reason: reason });
          setTimeout(broadcastTournament, 50);
        }
        return;
      }
      if (O.host) broadcast({ t: "end", result: result, reason: reason });
      // guest: host validates moves; end states are computed locally from the same moves, so only resign/draw need messages
    },
    reportResult: function (ctx, result, reason) {
      guestSend({ t: "result", ctx: { r: ctx.r, m: ctx.m, a: ctx.a, b: ctx.b }, result: result, reason: reason });
    },
    requestMatch: function (nx) {
      var T = BC.tournament();
      $("bStatus").textContent = "WAITING FOR THE HOST TO START YOUR MATCH…";
      guestSend({ t: "ready", r: nx.r, m: nx.m });
    },
    hostStartMatch: hostStartMatch,
    broadcastTournament: broadcastTournament,
    isRemoteParticipant: function () { return false; },
    online: O
  };

  function bind() { bindScores(); bindOnline(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.BCOnline = {
    WL_SCORE: WL_SCORE,
    validEth: function (a) { return ETH_RE.test(String(a || "").trim()); },
    dedupe: dedupeWL,
    localWL: localWL,
    localScores: localScores,
    wlName: wlName,
    wlIdentifier: wlIdentifier,
    configured: function () { return !!cfg(); }
  };
})();
