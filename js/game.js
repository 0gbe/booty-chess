/* Booty Chess — game UI, AI matches, pass & play, tournaments. */
(function () {
  "use strict";
  var E = window.BCEngine, A = window.BIAudio, P = window.BCPieces;
  var $ = function (id) { return document.getElementById(id); };
  var GLYPH = { w: { 1: "♙", 2: "♘", 3: "♗", 4: "♖", 5: "♕", 6: "♔" }, b: { 1: "♟", 2: "♞", 3: "♝", 4: "♜", 5: "♛", 6: "♚" } };
  var LEVEL_NAMES = { rookie: "ROOKIE", club: "CLUB", master: "MASTER", grandmaster: "GRANDMASTER" };
  var LEVEL_MULT = { rookie: 1, club: 2, master: 3.5, grandmaster: 5 };
  var AI_POOL = ["Plunger Pete", "Bidet Betty", "TP Tina", "Stinky Bot", "Golden Throne", "Flush Gordon", "Porcelain King", "Bubble Butt",
    "Sir Poopsalot", "Dookie Duke", "Loo Lucy", "Cistern Sam", "Soap Suds", "Royal Flush", "Tush Titan", "Booty Bot 3000",
    "Plop Queen", "Toot Master", "Wiggle GM", "Cheek Champ", "Peachy Keen", "Moon Unit", "Fart Knight", "Drain Brain",
    "Sewer Sage", "Pipe Dream", "Splash Zone", "Rimshot Rick", "Poo Patrol", "Bum Rush", "Tushy Tornado", "Booty Overlord"];
  var T_KEY = "bootyChessTournament_v1";
  var TOTAL_KEY = "bootyChessTotal_v1";
  var HI_KEY = "bootyChessHi_v1";

  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s); }

  var S = {
    screen: "title",
    setupMode: "ai",
    level: "club",
    color: "w",
    total: parseInt(lsGet(TOTAL_KEY, "0"), 10) || 0,
    hi: parseInt(lsGet(HI_KEY, "0"), 10) || 0
  };

  // ---------------- screens ----------------
  var PAGES = ["titleScreen", "setupScreen", "onlineScreen", "tSetupScreen", "bracketScreen", "gameScreen"];
  function showPage(id) {
    PAGES.forEach(function (p) { $(p).hidden = p !== id; });
    S.screen = id;
    if (id === "titleScreen") refreshTitle();
  }
  function refreshTitle() {
    $("tHi").textContent = String(Math.max(S.hi, S.total));
    $("hHi").textContent = String(Math.max(S.hi, S.total));
    var saved = loadT();
    $("resumeBox").hidden = !(saved && !saved.online);
    if (saved) $("resumeName").textContent = saved.name + " (" + saved.size + " players" + (saved.champion != null ? ", finished" : "") + ")";
  }

  // ---------------- AI worker ----------------
  var worker = null, workerFailed = false, jobSeq = 0, jobs = {};
  function getWorker() {
    if (worker || workerFailed) return worker;
    try {
      worker = new Worker("js/ai-worker.js");
      worker.onmessage = function (e) {
        var d = e.data, j = jobs[d.id];
        if (!j) return;
        delete jobs[d.id];
        j(d);
      };
      worker.onerror = function () { workerFailed = true; worker = null; };
    } catch (e) { workerFailed = true; worker = null; }
    return worker;
  }
  // Ask the AI for a move in a position. cb({move: uci|null, ...})
  function aiThink(fen, level, cb) {
    var id = ++jobSeq;
    var w = getWorker();
    if (w) {
      jobs[id] = function (d) {
        if (d.error) { cb(aiThinkSync(fen, level)); return; }
        cb(d);
      };
      w.postMessage({ id: id, fen: fen, level: level });
    } else {
      setTimeout(function () { cb(aiThinkSync(fen, level)); }, 30);
    }
  }
  function aiThinkSync(fen, level) {
    var g = new E.Game(fen);
    var s = new window.BCAI.Searcher();
    // keep fallback short so the UI doesn't freeze for long
    var saved = window.BCAI.LEVELS[level];
    var r = s.think(g, level === "grandmaster" ? "master" : level);
    return { move: r && r.move ? g.moveUci(r.move) : null, score: r ? r.score : 0, depth: r ? r.depth : 0 };
  }

  // ---------------- match ----------------
  var M = null; // current match
  var squares = [];

  function buildBoard() {
    var b = $("board");
    b.innerHTML = "";
    squares = [];
    for (var i = 0; i < 64; i++) {
      var d = document.createElement("div");
      d.className = "sq";
      var c = document.createElement("canvas");
      c.width = 120; c.height = 120;
      d.appendChild(c);
      b.appendChild(d);
      squares.push(d);
    }
  }

  function newMatch(opts) {
    M = {
      g: new E.Game(opts.fen || E.START_FEN),
      mode: opts.mode, // 'ai' | 'pass' | 'online' | 'tourney' | 'spectate'
      level: opts.level || "club",
      players: opts.players, // [{name, kind:'human'|'ai'|'remote', level}] index = color (0 white, 1 black)
      humanColor: opts.humanColor == null ? 0 : opts.humanColor,
      flipped: !!opts.flipped,
      autoFlip: !!opts.autoFlip,
      sans: [], ucis: [],
      selected: -1, targets: [],
      hint: null,
      over: false, result: null, reason: "",
      thinking: false,
      aiToken: 0,
      pendingPromo: null,
      ctx: opts.ctx || null, // tournament context
      lastMove: null,
      startedAt: Date.now(),
      drawOfferFrom: null,
      scored: false
    };
    if (M.mode === "ai") M.flipped = M.humanColor === 1;
    $("spectateBar").hidden = M.mode !== "spectate";
    $("btnUndo").disabled = M.mode === "online" || M.mode === "spectate";
    $("btnHint").disabled = M.mode === "spectate";
    $("btnDraw").disabled = M.mode === "spectate";
    $("btnResign").disabled = M.mode === "spectate";
    $("netLine").textContent = "";
    $("overScreen").hidden = true;
    showPage("gameScreen");
    render();
    A.chess.start();
    setTimeout(maybeAI, 350);
  }

  function sideKind(color) { return M.players[color].kind; }
  function isLocalTurn() {
    if (!M || M.over) return false;
    var k = sideKind(M.g.turn);
    return k === "human";
  }

  function viewSquare(i) {
    // i = 0..63 display index row-major from top-left; return 0x88 square
    var row = Math.floor(i / 8), col = i % 8;
    var rank = M && M.flipped ? row : 7 - row;
    var file = M && M.flipped ? 7 - col : col;
    return rank * 16 + file;
  }

  function render() {
    if (!M) return;
    var g = M.g, b = g.board;
    var check = g.inCheck();
    var kingSq = check ? g.kingSq(g.turn) : -1;
    var legalTargets = {};
    M.targets.forEach(function (m) { legalTargets[m.to] = m; });
    for (var i = 0; i < 64; i++) {
      var sq = viewSquare(i);
      var d = squares[i];
      var f = sq & 7, r = sq >> 4;
      var cls = "sq " + (((f + r) & 1) ? "light" : "dark");
      if (M.selected === sq) cls += " sel";
      if (M.lastMove && (M.lastMove.from === sq || M.lastMove.to === sq)) cls += " last";
      if (M.hint && (M.hint.from === sq || M.hint.to === sq)) cls += " hint";
      if (sq === kingSq) cls += " check";
      var tm = legalTargets[sq];
      if (tm) cls += (tm.flags & E.F_CAP) || b[sq] ? " cap" : " mv";
      d.className = cls;
      d.dataset.sq = sq;
      var c = d.firstChild, cx = c.getContext("2d");
      cx.clearRect(0, 0, 120, 120);
      var p = b[sq];
      if (p) P.drawPiece(cx, p & 7, p >> 3, 60, 62, 112);
      // coords
      var olds = d.querySelectorAll(".coord");
      for (var k = 0; k < olds.length; k++) olds[k].remove();
      var row = Math.floor(i / 8), col = i % 8;
      if (col === 0) { var s1 = document.createElement("span"); s1.className = "coord r"; s1.textContent = String(r + 1); d.appendChild(s1); }
      if (row === 7) { var s2 = document.createElement("span"); s2.className = "coord f"; s2.textContent = "abcdefgh"[f]; d.appendChild(s2); }
    }
    renderBars();
    renderMoves();
    renderStatus();
    renderHud();
  }

  function capturedLists() {
    var start = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1, 6: 1 };
    var cnt = [{ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }];
    var b = M.g.board;
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = b[sq];
      if (p) cnt[p >> 3][p & 7]++;
    }
    // captured by white = missing black pieces (promotions can make counts exceed; clamp at 0)
    var byW = [], byB = [];
    [5, 4, 3, 2, 1].forEach(function (t) {
      for (var i = 0; i < start[t] - cnt[1][t]; i++) byW.push(t);
      for (var j = 0; j < start[t] - cnt[0][t]; j++) byB.push(t);
    });
    return { byW: byW, byB: byB, matW: M.g.material(0), matB: M.g.material(1) };
  }

  function drawIcon(canvas, color) {
    var c = canvas.getContext("2d");
    c.clearRect(0, 0, canvas.width, canvas.height);
    P.drawPiece(c, 6, color, canvas.width / 2, canvas.height / 2 + 1, canvas.width * 0.95);
  }

  function renderBars() {
    var bottomColor = M.flipped ? 1 : 0;
    var topColor = bottomColor ^ 1;
    var caps = capturedLists();
    function fill(prefix, color) {
      $(prefix + "Name").textContent = M.players[color].name + (M.players[color].kind === "ai" ? " 🤖" : "");
      var list = color === 0 ? caps.byW : caps.byB;
      $(prefix + "Cap").textContent = list.map(function (t) { return GLYPH[color === 0 ? "b" : "w"][t]; }).join("");
      var diff = color === 0 ? caps.matW - caps.matB : caps.matB - caps.matW;
      $(prefix + "Adv").textContent = diff > 0 ? "+" + diff : "";
    }
    fill("top", topColor); fill("bot", bottomColor);
    drawIcon($("barTop").querySelector("canvas"), topColor);
    drawIcon($("barBottom").querySelector("canvas"), bottomColor);
    $("barTop").classList.toggle("active", !M.over && M.g.turn === topColor);
    $("barBottom").classList.toggle("active", !M.over && M.g.turn === bottomColor);
  }

  function renderMoves() {
    var tb = $("moveTable").querySelector("tbody");
    tb.innerHTML = "";
    for (var i = 0; i < M.sans.length; i += 2) {
      var tr = document.createElement("tr");
      var n = document.createElement("td"); n.className = "n"; n.textContent = (i / 2 + 1) + ".";
      var w = document.createElement("td"); w.textContent = M.sans[i];
      var b = document.createElement("td"); b.textContent = M.sans[i + 1] || "";
      if (i === M.sans.length - 1) w.className = "cur";
      if (i + 1 === M.sans.length - 1) b.className = "cur";
      tr.appendChild(n); tr.appendChild(w); tr.appendChild(b);
      tb.appendChild(tr);
    }
    var wrap = tb.parentNode.parentNode;
    wrap.scrollTop = wrap.scrollHeight;
  }

  function sideName(c) { return M.players[c].name; }

  function renderStatus() {
    var g = M.g, txt;
    if (M.over) txt = resultText();
    else if (M.thinking) txt = sideName(g.turn).toUpperCase() + " IS THINKING…";
    else {
      txt = (g.turn === 0 ? "PEACH" : "PLUM") + " TO MOVE · " + sideName(g.turn).toUpperCase();
      if (g.inCheck()) txt = "CHECK! " + txt;
      if (sideKind(g.turn) === "remote") txt = "WAITING FOR " + sideName(g.turn).toUpperCase() + "…";
    }
    $("statusLine").textContent = txt;
  }

  function resultText() {
    if (!M.result) return "";
    if (M.result === "draw") return "DRAW — " + M.reason.toUpperCase();
    var w = M.result === "w" ? 0 : 1;
    return sideName(w).toUpperCase() + " WINS — " + M.reason.toUpperCase();
  }

  function modeLabel() {
    if (!M) return "CHESS";
    if (M.mode === "ai") return "VS AI · " + LEVEL_NAMES[M.level];
    if (M.mode === "pass") return "PASS & PLAY";
    if (M.mode === "online") return "ONLINE";
    if (M.mode === "spectate") return "AI vs AI";
    if (M.mode === "tourney") return "TOURNAMENT";
    return "CHESS";
  }
  function renderHud() {
    $("hMode").textContent = modeLabel();
    $("hTurn").textContent = M ? (M.over ? "END" : M.g.turn === 0 ? "PEACH" : "PLUM") : "—";
    $("hMoves").textContent = M ? String(Math.ceil(M.sans.length / 2)) : "0";
    $("hScore").textContent = String(S.total);
    $("hHi").textContent = String(Math.max(S.hi, S.total));
  }

  function banner(text, ms) {
    var b = $("boardBanner");
    b.textContent = text; b.hidden = false;
    clearTimeout(banner.t);
    if (ms) banner.t = setTimeout(function () { b.hidden = true; }, ms);
  }

  // ---------------- moves ----------------
  function selectSquare(sq) {
    var p = M.g.board[sq];
    if (p && (p >> 3) === M.g.turn) {
      M.selected = sq;
      M.targets = M.g.legalMovesFrom(sq);
      A.chess.select();
    } else { M.selected = -1; M.targets = []; }
    render();
  }

  function tryMove(from, to, promo) {
    var found = M.g.findMove(from, to, promo);
    if (!found) return false;
    if (found.needsPromo) {
      M.pendingPromo = { from: from, to: to };
      showPromo();
      return true;
    }
    playMove(found, "local");
    return true;
  }

  function showPromo() {
    var box = $("promoChoices");
    box.innerHTML = "";
    [5, 4, 3, 2].forEach(function (t) {
      var btn = document.createElement("button");
      btn.dataset.promo = t;
      btn.setAttribute("aria-label", ["", "", "knight", "bishop", "rook", "queen"][t]);
      var c = document.createElement("canvas"); c.width = 100; c.height = 110;
      P.drawPiece(c.getContext("2d"), t, M.g.turn, 50, 56, 100);
      btn.appendChild(c);
      btn.addEventListener("click", function () {
        $("promoScreen").hidden = true;
        var pp = M.pendingPromo; M.pendingPromo = null;
        if (pp) tryMove(pp.from, pp.to, t);
      });
      box.appendChild(btn);
    });
    $("promoScreen").hidden = false;
  }

  function playMove(m, source) {
    var g = M.g;
    var san = g.san(m);
    var mover = g.turn;
    g.make(m);
    M.sans.push(san);
    M.ucis.push(g.moveUci(m));
    M.lastMove = { from: m.from, to: m.to };
    M.selected = -1; M.targets = []; M.hint = null;
    if (m.promo) A.chess.promote();
    else if (m.flags & (E.F_KS | E.F_QS)) A.chess.castle();
    else if (m.flags & E.F_CAP) A.chess.capture();
    else A.chess.move();
    var st = g.status();
    if (!st.over && st.check) setTimeout(function () { A.chess.check(); }, 120);
    if (M.autoFlip && M.mode === "pass" && !st.over) M.flipped = g.turn === 1;
    if (source === "local" && M.mode === "online" && window.BCNet) window.BCNet.sendMove(g.moveUci(m));
    if (st.over) { render(); endMatch(st.result, st.reason); return; }
    render();
    if (st.check) banner("CHECK", 900);
    maybeAI();
  }

  // apply a move received from the network (already validated by uci)
  function applyRemoteUci(uci) {
    if (!M || M.over) return false;
    var m = M.g.fromUci(uci);
    if (!m) return false;
    playMove(m, "remote");
    return true;
  }

  function maybeAI() {
    if (!M || M.over) return;
    var kind = sideKind(M.g.turn);
    if (kind !== "ai") return;
    M.thinking = true;
    renderStatus();
    var token = ++M.aiToken;
    var level = M.players[M.g.turn].level || M.level;
    var delay = M.mode === "spectate" ? 250 : 0;
    setTimeout(function () {
      if (!M || token !== M.aiToken) return;
      aiThink(M.g.fen(), level, function (res) {
        if (!M || token !== M.aiToken || M.over) return;
        M.thinking = false;
        var m = res && res.move ? M.g.fromUci(res.move) : null;
        if (!m) { var lm = M.g.legalMoves(); m = lm[Math.floor(Math.random() * lm.length)]; }
        if (m) playMove(m, "ai");
      });
    }, delay);
  }

  // ---------------- scoring ----------------
  function computeScore(outcome, level, fullMoves, matAdv, mode) {
    // outcome: 'win' | 'loss' | 'draw' for the scoring human
    var mult = LEVEL_MULT[level] || 1;
    if (mode === "pass" || mode === "online") mult = 2;
    var pts;
    if (outcome === "win") {
      pts = 1000 * mult;
      pts += Math.max(0, 60 - fullMoves) * 20 * mult / 2; // fast checkmates pay more
      pts += Math.max(0, matAdv) * 50;
      pts += 250; // win bonus
    } else if (outcome === "draw") {
      pts = 300 * mult;
    } else {
      pts = 100;
    }
    return Math.round(pts);
  }

  function addScore(pts) {
    S.total += pts;
    lsSet(TOTAL_KEY, String(S.total));
    var best = Math.max(S.hi, S.total);
    var newHi = S.total > S.hi && pts > 0;
    S.hi = best;
    lsSet(HI_KEY, String(S.hi));
    return newHi;
  }

  // Which side is "the player" for scoring purposes
  function scoringColor() {
    if (M.mode === "ai") return M.humanColor;
    if (M.mode === "online") return M.humanColor;
    if (M.mode === "pass") return M.result === "b" ? 1 : 0;
    if (M.mode === "tourney") {
      if (M.players[0].kind === "human") return 0;
      if (M.players[1].kind === "human") return 1;
    }
    return -1;
  }

  function endMatch(result, reason) {
    M.over = true; M.result = result; M.reason = reason; M.thinking = false;
    M.aiToken++;
    render();
    banner(result === "draw" ? "DRAW" : "CHECKMATE".indexOf(reason) >= 0 && reason === "checkmate" ? "CHECKMATE" : resultText(), 0);
    var sc = scoringColor();
    var pts = 0, outcome = "";
    if (sc >= 0) {
      outcome = result === "draw" ? "draw" : ((result === "w" ? 0 : 1) === sc ? "win" : "loss");
      var caps = capturedLists();
      var adv = sc === 0 ? caps.matW - caps.matB : caps.matB - caps.matW;
      pts = computeScore(outcome, M.level, Math.ceil(M.sans.length / 2), adv, M.mode);
      if (M.mode === "tourney" && outcome === "win") pts += 250;
    }
    var newHi = pts ? addScore(pts) : false;
    M.points = pts;
    if (outcome === "win") A.chess.win(); else if (outcome === "loss") A.chess.lose(); else A.chess.draw();
    if (M.ctx && M.ctx.tournament) tournamentMatchEnded(result, reason);
    if (M.mode === "online" && window.BCNet) window.BCNet.onLocalGameEnd(result, reason);
    setTimeout(function () { showResult(pts, newHi, outcome); }, M.mode === "spectate" ? 600 : 1100);
  }

  function showResult(pts, newHi, outcome) {
    if (!M) return;
    $("boardBanner").hidden = true;
    var title = M.reason === "checkmate" ? "CHECKMATE" : M.result === "draw" ? "DRAW" : M.reason.toUpperCase();
    $("oTitle").textContent = title;
    $("oSub").textContent = resultText();
    $("oResult").textContent = outcome ? outcome.toUpperCase() : (M.result === "draw" ? "DRAW" : sideName(M.result === "w" ? 0 : 1).toUpperCase() + " WINS");
    $("oMoves").textContent = String(Math.ceil(M.sans.length / 2));
    $("oScore").textContent = String(pts);
    $("oTotal").textContent = String(S.total);
    $("oHi").textContent = String(Math.max(S.hi, S.total));
    $("newHi").hidden = !newHi;
    var tourney = !!(M.ctx && M.ctx.tournament);
    $("btnAgain").textContent = tourney ? "▶ BRACKET" : "↻ NEXT";
    $("btnRematch").hidden = tourney || M.mode === "online";
    $("scoreSubmit").hidden = pts <= 0 && !outcome;
    $("overScreen").hidden = false;
    renderHud();
    if (window.BCOnlineHook) window.BCOnlineHook();
  }

  // ---------------- controls ----------------
  var drag = null;
  function sqFromEvent(e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el) return -1;
    var sq = el.closest ? el.closest(".sq") : null;
    return sq ? parseInt(sq.dataset.sq, 10) : -1;
  }
  function canInteract() {
    if (!M || M.over || M.pendingPromo) return false;
    if (!$("promoScreen").hidden || !$("overScreen").hidden || !$("confirmScreen").hidden) return false;
    return isLocalTurn() && !M.thinking;
  }
  function bindBoard() {
    var b = $("board");
    b.addEventListener("pointerdown", function (e) {
      if (!canInteract()) { if (M && !M.over && !isLocalTurn() && M.thinking) return; return; }
      var sq = sqFromEvent(e);
      if (sq < 0) return;
      e.preventDefault();
      if (M.selected >= 0 && M.targets.some(function (m) { return m.to === sq; })) {
        tryMove(M.selected, sq);
        return;
      }
      var p = M.g.board[sq];
      if (p && (p >> 3) === M.g.turn) {
        selectSquare(sq);
        drag = { from: sq, x: e.clientX, y: e.clientY, moved: false };
      } else {
        if (M.selected >= 0) { A.chess.illegal(); }
        M.selected = -1; M.targets = []; render();
      }
    });
    b.addEventListener("pointermove", function (e) {
      if (!drag) return;
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 8) drag.moved = true;
    });
    window.addEventListener("pointerup", function (e) {
      if (!drag) return;
      var d = drag; drag = null;
      if (!d.moved || !canInteract()) return;
      var sq = sqFromEvent(e);
      if (sq < 0 || sq === d.from) return;
      if (M.targets.some(function (m) { return m.to === sq; }) && M.selected === d.from) tryMove(d.from, sq);
      else {
        var p = M.g.board[sq];
        if (p && (p >> 3) === M.g.turn) selectSquare(sq);
        else { M.selected = -1; M.targets = []; render(); }
      }
    });
  }

  function undo() {
    if (!M || M.mode === "online" || M.mode === "spectate") return;
    if (M.thinking) return;
    if (!M.g.history.length) return;
    if (M.over) { M.over = false; $("overScreen").hidden = true; $("boardBanner").hidden = true; }
    var pops = 1;
    if (M.mode === "ai" || (M.mode === "tourney" && (M.players[0].kind === "ai" || M.players[1].kind === "ai"))) {
      // undo back to the human's turn
      pops = 0;
      var tmp = M.g.history.length;
      while (tmp - pops > 0 && pops < 2) {
        pops++;
        // stop if after popping, it's human to move
        var turnAfter = (M.g.turn + pops) & 1;
        if (M.players[turnAfter].kind === "human") break;
      }
    }
    for (var i = 0; i < pops && M.g.history.length; i++) { M.g.undo(); M.sans.pop(); M.ucis.pop(); }
    M.aiToken++;
    M.thinking = false;
    var h = M.g.history[M.g.history.length - 1];
    M.lastMove = h ? { from: h.m.from, to: h.m.to } : null;
    M.selected = -1; M.targets = []; M.hint = null;
    M.result = null;
    render();
    maybeAI();
  }

  function hint() {
    if (!M || M.over || !isLocalTurn()) return;
    $("statusLine").textContent = "FINDING A HINT…";
    var fen = M.g.fen(), token = M.aiToken;
    aiThink(fen, "master", function (res) {
      if (!M || token !== M.aiToken || M.g.fen() !== fen) return;
      var m = res && res.move ? M.g.fromUci(res.move) : null;
      if (m) { M.hint = { from: m.from, to: m.to }; render(); $("statusLine").textContent = "HINT: " + M.g.san(m).toUpperCase(); }
    });
  }

  function confirmBox(title, text, yes) {
    $("cfTitle").textContent = title;
    $("cfText").textContent = text;
    $("confirmScreen").hidden = false;
    $("cfYes").onclick = function () { $("confirmScreen").hidden = true; yes(); };
    $("cfNo").onclick = function () { $("confirmScreen").hidden = true; };
  }

  function resign() {
    if (!M || M.over) return;
    if (M.mode === "spectate") return;
    var loser;
    if (M.mode === "ai") loser = M.humanColor;
    else if (M.mode === "online") loser = M.humanColor;
    else loser = M.g.turn; // pass & play: side to move resigns
    if (M.mode === "tourney") {
      // resigning side = the local human if only one, else side to move
      var humans = [0, 1].filter(function (c) { return M.players[c].kind === "human"; });
      loser = humans.length === 1 ? humans[0] : M.g.turn;
    }
    confirmBox("RESIGN?", sideName(loser) + " resigns this game.", function () {
      if (M.mode === "online" && window.BCNet) window.BCNet.sendResign();
      endMatch(loser === 0 ? "b" : "w", "resignation");
    });
  }

  function offerDraw() {
    if (!M || M.over || M.mode === "spectate") return;
    if (M.mode === "online" && window.BCNet) { window.BCNet.sendDrawOffer(); $("netLine").textContent = "DRAW OFFER SENT"; return; }
    if (M.mode === "ai" || (M.players[0].kind === "ai" || M.players[1].kind === "ai")) {
      // AI accepts a draw only if it is clearly worse
      var s = window.BCAI.evaluate(M.g); // side to move perspective
      var aiColor = M.players[0].kind === "ai" ? 0 : 1;
      var aiPersp = M.g.turn === aiColor ? s : -s;
      if (aiPersp < -250 || M.sans.length > 120) endMatch("draw", "agreement");
      else { banner("AI DECLINES DRAW", 1200); A.chess.illegal(); }
      return;
    }
    confirmBox("DRAW?", "Both friends agree to a draw?", function () { endMatch("draw", "agreement"); });
  }

  // ---------------- tournaments ----------------
  var T = null;
  var tFriends = [];
  var tSize = 8, tLevel = "club";

  function saveT() { if (T && !T.online) lsSet(T_KEY, JSON.stringify(T)); }
  function loadT() { try { return JSON.parse(lsGet(T_KEY, "null")); } catch (e) { return null; } }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  function roundName(size, roundIdx, totalRounds) {
    var remaining = size >> roundIdx;
    if (remaining === 2) return "FINAL";
    if (remaining === 4) return "SEMI-FINALS";
    if (remaining === 8) return "QUARTER-FINALS";
    return "ROUND OF " + remaining;
  }

  function createTournament(opts) {
    var size = opts.size;
    var players = opts.players.slice(0, size).map(function (p, i) { return Object.assign({ id: i }, p); });
    var used = {};
    players.forEach(function (p) { used[p.name.toLowerCase()] = 1; });
    var pool = shuffle(AI_POOL.slice());
    var ai = 0;
    while (players.length < size) {
      var nm = pool[ai % pool.length] + (ai >= pool.length ? " " + (Math.floor(ai / pool.length) + 1) : "");
      ai++;
      if (used[nm.toLowerCase()]) continue;
      players.push({ id: players.length, name: nm, kind: "ai", level: opts.level });
    }
    shuffle(players);
    players.forEach(function (p, i) { p.seed = i + 1; });
    var rounds = [];
    var n = size, r = 0;
    var first = [];
    for (var i = 0; i < n; i += 2) first.push({ a: players[i].id, b: players[i + 1].id, winner: null, result: "", score: "" });
    rounds.push(first);
    n = n / 4;
    while (n >= 1) {
      var rd = [];
      for (i = 0; i < n; i++) rd.push({ a: null, b: null, winner: null, result: "", score: "" });
      rounds.push(rd);
      if (n === 1) break;
      n = n / 2;
    }
    // rounds: [round0 matches, round1 matches, ..., final] plus champion slot at end
    T = {
      name: opts.name || "Booty Cup", size: size, level: opts.level, players: players, rounds: rounds,
      champion: null, online: !!opts.online, created: Date.now(), placements: {}, log: []
    };
    saveT();
    return T;
  }

  function player(id) { if (id == null || !T) return null; for (var i = 0; i < T.players.length; i++) if (T.players[i].id === id) return T.players[i]; return null; }

  function nextMatchIndex() {
    if (!T || T.champion != null) return null;
    for (var r = 0; r < T.rounds.length; r++) {
      for (var m = 0; m < T.rounds[r].length; m++) {
        var mt = T.rounds[r][m];
        if (mt.winner == null && mt.a != null && mt.b != null) return { r: r, m: m };
      }
    }
    return null;
  }

  function advance(r, m, winnerId, result, score) {
    var mt = T.rounds[r][m];
    mt.winner = winnerId;
    mt.result = result;
    mt.score = score || "";
    var loser = mt.a === winnerId ? mt.b : mt.a;
    var remaining = T.size >> r; // players in this round
    // placement: losers of round r share place remaining/2 + 1
    T.placements[loser] = remaining / 2 + 1;
    if (r === T.rounds.length - 1) {
      T.champion = winnerId;
      T.placements[winnerId] = 1;
    } else {
      var nx = T.rounds[r + 1][Math.floor(m / 2)];
      if (m % 2 === 0) nx.a = winnerId; else nx.b = winnerId;
    }
    saveT();
    if (T.online && window.BCNet) window.BCNet.broadcastTournament();
  }

  function renderBracket() {
    if (!T) return;
    $("bTitle").textContent = T.name.toUpperCase();
    var box = $("bracket");
    box.innerHTML = "";
    var nx = nextMatchIndex();
    T.rounds.forEach(function (rd, r) {
      var col = document.createElement("div");
      col.className = "bround";
      var h = document.createElement("h4");
      h.textContent = roundName(T.size, r, T.rounds.length);
      col.appendChild(h);
      rd.forEach(function (mt, m) {
        var el = document.createElement("div");
        el.className = "bmatch";
        if (nx && nx.r === r && nx.m === m) el.className += " next";
        if (T.live && T.live.r === r && T.live.m === m) el.className += " live";
        [mt.a, mt.b].forEach(function (pid, idx) {
          var s = document.createElement("div");
          s.className = "bslot";
          var p = player(pid);
          if (mt.winner != null && pid != null) s.className += mt.winner === pid ? " win" : " lose";
          var nm = document.createElement("span"); nm.className = "nm";
          nm.textContent = p ? (p.kind === "ai" ? "🤖 " : p.kind === "remote" ? "🌐 " : "👤 ") + p.name : "—";
          var sc = document.createElement("span"); sc.className = "sc";
          sc.textContent = mt.winner != null && pid != null ? (mt.winner === pid ? (mt.score || "1") : "0") : "";
          s.appendChild(nm); s.appendChild(sc);
          el.appendChild(s);
        });
        col.appendChild(el);
      });
      box.appendChild(col);
    });
    var champCol = document.createElement("div");
    champCol.className = "bround";
    champCol.innerHTML = "<h4>CHAMPION</h4>";
    var cel = document.createElement("div");
    cel.className = "bmatch";
    var cs = document.createElement("div"); cs.className = "bslot win";
    cs.textContent = T.champion != null ? "👑 " + player(T.champion).name : "—";
    cel.appendChild(cs); champCol.appendChild(cel);
    box.appendChild(champCol);

    // status / next
    var nm = $("nextMatch");
    if (T.champion != null) {
      nm.innerHTML = "";
      $("champBox").hidden = false;
      $("champBox").textContent = "👑 " + player(T.champion).name.toUpperCase() + " IS THE " + T.name.toUpperCase() + " CHAMPION! 👑";
      $("btnPlayMatch").hidden = true;
      $("btnSimMatch").hidden = true;
    } else {
      $("champBox").hidden = true;
      $("btnPlayMatch").hidden = false;
      $("btnSimMatch").hidden = false;
      if (nx) {
        var mt = T.rounds[nx.r][nx.m];
        var pa = player(mt.a), pb = player(mt.b);
        nm.innerHTML = "NEXT: <b>" + roundName(T.size, nx.r) + "</b> · " + esc(pa.name) + " vs " + esc(pb.name);
        var mine = canLocalPlay(pa, pb);
        $("btnPlayMatch").textContent = pa.kind === "ai" && pb.kind === "ai" ? "▶ WATCH AI MATCH" : mine ? (T.online && T.isHost && pa.kind !== "human" && pb.kind !== "human" ? "▶ START ONLINE MATCH" : "▶ PLAY NEXT MATCH") : "⏳ WAITING FOR YOUR MATCH";
        $("btnPlayMatch").disabled = !mine && !(pa.kind === "ai" && pb.kind === "ai" && (!T.online || T.isHost));
      }
    }
    renderStandings();
    showPage("bracketScreen");
  }

  function canLocalPlay(pa, pb) {
    if (!T.online) return true;
    // online: a remote player plays their own match on their device; host can watch AI matches
    if (T.isHost) return true; // host starts every match; remote players get a "match" message
    var me = T.myId;
    return pa.id === me || pb.id === me;
  }

  function renderStandings() {
    var ol = $("standings");
    ol.innerHTML = "";
    var rows = T.players.map(function (p) {
      var place = T.placements[p.id];
      var alive = place == null;
      return { p: p, place: place || 0, alive: alive };
    });
    rows.sort(function (a, b) {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.alive) return a.p.seed - b.p.seed;
      return a.place - b.place;
    });
    rows.forEach(function (r, i) {
      var li = document.createElement("li");
      var a = document.createElement("span"); a.textContent = r.alive ? "•" : "#" + r.place;
      var b = document.createElement("span"); b.textContent = (r.p.kind === "ai" ? "🤖 " : "👤 ") + r.p.name;
      var c = document.createElement("span"); c.textContent = r.alive ? "IN" : r.place === 1 ? "CHAMPION" : "OUT";
      if (c.textContent === "CHAMPION") { var bb = document.createElement("b"); bb.textContent = c.textContent; c.textContent = ""; c.appendChild(bb); }
      li.appendChild(a); li.appendChild(b); li.appendChild(c);
      ol.appendChild(li);
    });
  }

  function startTournamentMatch(r, m, spectate) {
    var mt = T.rounds[r][m];
    var pa = player(mt.a), pb = player(mt.b);
    T.live = { r: r, m: m };
    var bothAI = pa.kind === "ai" && pb.kind === "ai";
    var mode = bothAI || spectate ? "spectate" : "tourney";
    // online remote opponent
    if (T.online && (pa.kind === "remote" || pb.kind === "remote")) mode = "online";
    var players = [
      { name: pa.name, kind: pa.kind === "remote" && pa.id === T.myId ? "human" : pa.kind, level: pa.level || T.level, id: pa.id },
      { name: pb.name, kind: pb.kind === "remote" && pb.id === T.myId ? "human" : pb.kind, level: pb.level || T.level, id: pb.id }
    ];
    if (T.online && mode === "online") {
      players.forEach(function (p) { if (p.kind === "remote" && p.id === T.myId) p.kind = "human"; });
    }
    var humanColor = players[0].kind === "human" ? 0 : players[1].kind === "human" ? 1 : 0;
    // if both local humans, pass & play
    newMatch({
      mode: mode === "tourney" && players[0].kind === "human" && players[1].kind === "human" ? "pass" : mode,
      level: T.level, players: players, humanColor: humanColor,
      autoFlip: players[0].kind === "human" && players[1].kind === "human",
      ctx: { tournament: true, r: r, m: m, a: mt.a, b: mt.b }
    });
    if (M.mode === "pass") M.ctx = { tournament: true, r: r, m: m, a: mt.a, b: mt.b };
    $("hMode").textContent = "🏆 " + roundName(T.size, r);
  }

  function tournamentMatchEnded(result, reason) {
    var ctx = M.ctx;
    if (!ctx) return;
    if (T.online && !T.isHost && M.mode === "online") {
      // guest reports result to host
      if (window.BCNet) window.BCNet.reportResult(ctx, result, reason);
      return;
    }
    if (T.online && M.mode === "online" && window.BCNet && window.BCNet.isRemoteParticipant && !window.BCNet.isRemoteParticipant(ctx)) {
      // host playing
    }
    var winnerColor = result === "draw" ? tiebreak() : result === "w" ? 0 : 1;
    var winnerId = winnerColor === 0 ? ctx.a : ctx.b;
    var score = result === "draw" ? "½*" : "1";
    T.live = null;
    advance(ctx.r, ctx.m, winnerId, reason + (result === "draw" ? " (tiebreak)" : ""), score);
    awardPlacement();
  }

  function tiebreak() {
    // drawn tournament game: more material wins; equal material -> seeded coin (higher seed... random but deterministic-ish)
    var mw = M.g.material(0), mb = M.g.material(1);
    if (mw !== mb) return mw > mb ? 0 : 1;
    return Math.random() < 0.5 ? 0 : 1;
  }

  var awardedChamp = false;
  function awardPlacement() {
    if (!T || T.champion == null || T.awarded) return;
    T.awarded = true;
    // bonus for the local human's placement
    var me = T.players.filter(function (p) { return p.kind === "human" && (!T.online || p.id === T.myId || T.isHost); })[0];
    if (T.online && !T.isHost) me = player(T.myId);
    if (me) {
      var place = T.placements[me.id] || T.size;
      var bonus = place === 1 ? 2000 + T.size * 150 : place === 2 ? 800 + T.size * 40 : place <= 4 ? 400 : 100;
      bonus = Math.round(bonus * (LEVEL_MULT[T.level] || 1) / 2);
      addScore(bonus);
      T.bonus = bonus;
    }
    saveT();
  }

  // Simulate AI vs AI matches quickly (and spectate optional). Sim uses club/level engine synchronously but short.
  function simulateMatch(r, m, cb) {
    var mt = T.rounds[r][m];
    var g = new E.Game();
    var la = (player(mt.a).level || T.level), lb = (player(mt.b).level || T.level);
    // simulation strength capped to club for speed
    if (la === "master" || la === "grandmaster") la = "club";
    if (lb === "master" || lb === "grandmaster") lb = "club";
    var plies = 0;
    function step() {
      var st = g.status();
      if (st.over || plies > 220) {
        var winnerColor;
        var res = st.over ? st.result : (g.material(0) === g.material(1) ? (Math.random() < 0.5 ? "w" : "b") : g.material(0) > g.material(1) ? "w" : "b");
        if (res === "draw") res = g.material(0) >= g.material(1) ? "w" : "b";
        winnerColor = res === "w" ? 0 : 1;
        advance(r, m, winnerColor === 0 ? mt.a : mt.b, st.reason || "adjudicated", "1");
        cb();
        return;
      }
      aiThink(g.fen(), g.turn === 0 ? la : lb, function (out) {
        var mv = out && out.move ? g.fromUci(out.move) : null;
        if (!mv) { var lm = g.legalMoves(); mv = lm[0]; }
        g.make(mv); plies++;
        step();
      });
    }
    step();
  }

  function simAllAI(cb) {
    var nx = nextMatchIndex();
    if (!nx) { cb(); return; }
    var mt = T.rounds[nx.r][nx.m];
    var pa = player(mt.a), pb = player(mt.b);
    if (pa.kind === "ai" && pb.kind === "ai") {
      $("bStatus").textContent = "SIMULATING " + pa.name.toUpperCase() + " VS " + pb.name.toUpperCase() + "…";
      simulateMatch(nx.r, nx.m, function () { renderBracket(); simAllAI(cb); });
    } else cb();
  }

  // ---------------- setup UI ----------------
  function renderFriends() {
    var box = $("tEntrants");
    box.innerHTML = "";
    var you = $("tYou").value.trim() || "You";
    var all = [{ name: you, you: true }].concat(tFriends.map(function (n) { return { name: n }; }));
    all.forEach(function (p, i) {
      var el = document.createElement("span");
      el.className = "pl";
      el.textContent = "👤 " + p.name;
      if (!p.you) {
        var x = document.createElement("button"); x.textContent = "✕"; x.setAttribute("aria-label", "Remove " + p.name);
        x.addEventListener("click", function () { tFriends.splice(i - 1, 1); renderFriends(); });
        el.appendChild(x);
      }
      box.appendChild(el);
    });
    var fill = Math.max(0, tSize - all.length);
    $("tFillNote").textContent = all.length + " friend" + (all.length === 1 ? "" : "s") + " entered · " + fill + " slot" + (fill === 1 ? "" : "s") + " filled with @theb00tyspace AI (" + LEVEL_NAMES[tLevel] + ").";
  }

  function segBind(id, attr, cb) {
    $(id).addEventListener("click", function (e) {
      var b = e.target.closest(".segbtn");
      if (!b) return;
      Array.prototype.forEach.call($(id).querySelectorAll(".segbtn"), function (x) { x.classList.toggle("on", x === b); });
      A.click();
      cb(b.dataset[attr]);
    });
  }

  function startAIorPass() {
    if (S.setupMode === "ai") {
      var col = S.color === "r" ? (Math.random() < 0.5 ? 0 : 1) : S.color === "b" ? 1 : 0;
      var players = [{ name: "Peach", kind: "human" }, { name: "Plum", kind: "human" }];
      players[col] = { name: "You", kind: "human" };
      players[col ^ 1] = { name: LEVEL_NAMES[S.level] + " AI", kind: "ai", level: S.level };
      newMatch({ mode: "ai", level: S.level, players: players, humanColor: col });
    } else {
      var n1 = $("p1Name").value.trim() || "Friend 1";
      var n2 = $("p2Name").value.trim() || "Friend 2";
      newMatch({ mode: "pass", players: [{ name: n1, kind: "human" }, { name: n2, kind: "human" }], autoFlip: $("autoFlipPass").checked });
    }
  }

  function leaveGame(toBracket) {
    if (M) { M.aiToken++; M.thinking = false; }
    $("overScreen").hidden = true;
    $("boardBanner").hidden = true;
    if (toBracket && T) { renderBracket(); return; }
    showPage("titleScreen");
  }

  function bind() {
    buildBoard();
    bindBoard();
    getWorker();

    $("btnVsAI").addEventListener("click", function () { S.setupMode = "ai"; $("setupTitle").textContent = "PLAY VS AI"; $("setupAI").hidden = false; $("setupPass").hidden = true; showPage("setupScreen"); A.click(); });
    $("btnPass").addEventListener("click", function () { S.setupMode = "pass"; $("setupTitle").textContent = "PASS & PLAY"; $("setupAI").hidden = true; $("setupPass").hidden = false; showPage("setupScreen"); A.click(); });
    $("btnSetupBack").addEventListener("click", function () { showPage("titleScreen"); });
    $("btnSetupStart").addEventListener("click", startAIorPass);
    segBind("segLevel", "level", function (v) { S.level = v; });
    segBind("segColor", "color", function (v) { S.color = v; });
    $("btnHow").addEventListener("click", function () { $("howBox").hidden = !$("howBox").hidden; });
    $("btnTourney").addEventListener("click", function () { tFriends = []; renderFriends(); showPage("tSetupScreen"); });
    $("btnTSetupBack").addEventListener("click", function () { showPage("titleScreen"); });
    segBind("segSize", "size", function (v) { tSize = parseInt(v, 10); renderFriends(); });
    segBind("segTLevel", "level", function (v) { tLevel = v; renderFriends(); });
    $("tYou").addEventListener("input", renderFriends);
    function addFriend() {
      var n = $("tFriend").value.trim();
      if (!n) return;
      var you = $("tYou").value.trim() || "You";
      if (tFriends.length + 1 >= tSize) { $("tFillNote").textContent = "All " + tSize + " slots are friends already."; return; }
      if (n.toLowerCase() === you.toLowerCase() || tFriends.some(function (f) { return f.toLowerCase() === n.toLowerCase(); })) n = n + " " + (tFriends.length + 2);
      tFriends.push(n.slice(0, 16));
      $("tFriend").value = "";
      renderFriends();
    }
    $("btnAddFriend").addEventListener("click", addFriend);
    $("tFriend").addEventListener("keydown", function (e) { if (e.key === "Enter") addFriend(); });
    $("btnTCreate").addEventListener("click", function () {
      var you = $("tYou").value.trim() || "You";
      var players = [{ name: you, kind: "human" }].concat(tFriends.map(function (n) { return { name: n, kind: "human" }; }));
      createTournament({ name: $("tName").value.trim() || "Booty Cup", size: tSize, level: tLevel, players: players });
      $("bStatus").textContent = "";
      renderBracket();
    });
    $("btnResumeT").addEventListener("click", function () { T = loadT(); if (T) renderBracket(); });
    $("btnBracketMenu").addEventListener("click", function () { showPage("titleScreen"); });
    $("btnNewT").addEventListener("click", function () { tFriends = []; renderFriends(); showPage("tSetupScreen"); });
    $("btnPlayMatch").addEventListener("click", function () {
      var nx = nextMatchIndex();
      if (!nx) return;
      if (T.online && window.BCNet && !T.isHost) { window.BCNet.requestMatch(nx); return; }
      if (T.online && T.isHost && window.BCNet) { window.BCNet.hostStartMatch(nx); return; }
      startTournamentMatch(nx.r, nx.m);
    });
    $("btnSimMatch").addEventListener("click", function () {
      if (T.online && !T.isHost) return;
      $("btnSimMatch").disabled = true;
      simAllAI(function () { $("btnSimMatch").disabled = false; $("bStatus").textContent = ""; awardPlacement(); renderBracket(); });
    });

    $("btnUndo").addEventListener("click", undo);
    $("btnHint").addEventListener("click", hint);
    $("btnFlip").addEventListener("click", function () { if (M) { M.flipped = !M.flipped; render(); } });
    $("btnDraw").addEventListener("click", offerDraw);
    $("btnResign").addEventListener("click", resign);
    function menuFromGame() {
      if (M && !M.over) {
        confirmBox("LEAVE GAME?", "This game will be abandoned.", function () {
          if (M.mode === "online" && window.BCNet) window.BCNet.sendResign();
          if (T) T.live = null;
          leaveGame(!!(M.ctx && M.ctx.tournament));
        });
      } else leaveGame(!!(M && M.ctx && M.ctx.tournament));
    }
    $("btnGameMenu").addEventListener("click", menuFromGame);
    $("btnMenuTop").addEventListener("click", function () {
      if (S.screen === "gameScreen") menuFromGame();
      else showPage("titleScreen");
    });
    $("btnSkipSim").addEventListener("click", function () {
      // finish spectated AI match quickly by simulation from current position
      if (!M || M.mode !== "spectate" || M.over) return;
      M.aiToken++;
      var g = M.g, plies = 0;
      (function step() {
        var st = g.status();
        if (st.over || plies > 200) {
          if (st.over) endMatch(st.result, st.reason);
          else endMatch(g.material(0) >= g.material(1) ? "w" : "b", "adjudicated");
          return;
        }
        var lvl = M.players[g.turn].level || "club";
        if (lvl === "grandmaster" || lvl === "master") lvl = "club";
        aiThink(g.fen(), lvl, function (out) {
          if (!M || M.over) return;
          var mv = out && out.move ? g.fromUci(out.move) : null;
          if (!mv) mv = g.legalMoves()[0];
          if (!mv) { endMatch(g.material(0) >= g.material(1) ? "w" : "b", "adjudicated"); return; }
          var san = g.san(mv);
          g.make(mv); M.sans.push(san); M.lastMove = { from: mv.from, to: mv.to }; plies++;
          step();
        });
      })();
    });

    $("btnAgain").addEventListener("click", function () {
      $("overScreen").hidden = true;
      if (M && M.ctx && M.ctx.tournament) { awardPlacement(); renderBracket(); return; }
      if (M && M.mode === "online") { leaveGame(false); return; }
      startAIorPass();
    });
    $("btnRematch").addEventListener("click", function () {
      $("overScreen").hidden = true;
      if (!M) return;
      if (M.mode === "ai") {
        var col = M.humanColor ^ 1; // swap colors
        var players = [{ name: "x", kind: "human" }, { name: "x", kind: "human" }];
        players[col] = { name: "You", kind: "human" };
        players[col ^ 1] = { name: LEVEL_NAMES[M.level] + " AI", kind: "ai", level: M.level };
        newMatch({ mode: "ai", level: M.level, players: players, humanColor: col });
      } else {
        var ps = M.players.slice().reverse();
        newMatch({ mode: M.mode, level: M.level, players: ps, autoFlip: M.autoFlip });
      }
    });
    $("btnMenu").addEventListener("click", function () { leaveGame(false); });

    $("btnMute").addEventListener("click", function () {
      var m = A.toggleMute();
      $("btnMute").classList.toggle("off", m);
      $("btnMute").textContent = m ? "✕" : "♪";
    });
    if (A.muted) { $("btnMute").classList.add("off"); $("btnMute").textContent = "✕"; }

    window.addEventListener("keydown", function (e) {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      var k = e.key.toLowerCase();
      if (k === "m") $("btnMute").click();
      if (S.screen !== "gameScreen") return;
      if (k === "f") $("btnFlip").click();
      if (k === "h") hint();
      if (k === "u") undo();
      if (k === "escape") menuFromGame();
    });

    // legend art
    var lc = $("legend"), lx = lc.getContext("2d");
    lx.clearRect(0, 0, 440, 120);
    if (window.BISprites) window.BISprites.drawBooty(lx, 220, 62, 1.25, { t: 0 });
    [4, 2, 3, 5, 6, 1].forEach(function (t, i) {
      var x = i < 3 ? 40 + i * 42 : 300 + (i - 3) * 42;
      P.drawPiece(lx, t, i % 2, x, 64, 52);
    });

    renderHud();
    refreshTitle();
    showPage("titleScreen");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  // hooks for online module + tests
  window.BC = {
    state: function () { return M; },
    tournament: function () { return T; },
    setTournament: function (t) { T = t; },
    newMatch: newMatch,
    applyRemoteUci: applyRemoteUci,
    endMatch: endMatch,
    renderBracket: renderBracket,
    render: render,
    showPage: showPage,
    createTournament: createTournament,
    advance: advance,
    nextMatchIndex: nextMatchIndex,
    startTournamentMatch: startTournamentMatch,
    awardPlacement: awardPlacement,
    simulateMatch: simulateMatch,
    total: function () { return S.total; },
    banner: banner,
    engine: E
  };
})();
