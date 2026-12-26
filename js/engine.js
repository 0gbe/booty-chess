/* Booty Chess — full chess rules engine (0x88 board). Works in browser, Web Worker and Node. */
(function (root) {
  "use strict";
  var EMPTY = 0, PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  var WHITE = 0, BLACK = 1;
  var FILES = "abcdefgh";

  // move flags
  var F_CAP = 1, F_EP = 2, F_DOUBLE = 4, F_KS = 8, F_QS = 16, F_PROMO = 32;

  var KNIGHT_D = [33, 31, 18, 14, -33, -31, -18, -14];
  var KING_D = [16, -16, 1, -1, 17, 15, -15, -17];
  var BISHOP_D = [17, 15, -15, -17];
  var ROOK_D = [16, -16, 1, -1];

  function fileOf(sq) { return sq & 7; }
  function rankOf(sq) { return sq >> 4; }
  function sqName(sq) { return FILES[fileOf(sq)] + (rankOf(sq) + 1); }
  function nameSq(s) {
    var f = FILES.indexOf(s[0]), r = parseInt(s[1], 10) - 1;
    if (f < 0 || r < 0 || r > 7) return -1;
    return r * 16 + f;
  }
  function typeOf(p) { return p & 7; }
  function colorOf(p) { return p >> 3; }
  function mk(color, type) { return (color << 3) | type; }

  function Game(fen) {
    this.board = new Uint8Array(128);
    this.history = [];
    this.rep = {};
    this.load(fen || START_FEN);
  }

  var START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  Game.prototype.load = function (fen) {
    var parts = fen.trim().split(/\s+/);
    this.board = new Uint8Array(128);
    var rows = parts[0].split("/");
    var map = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };
    for (var r = 0; r < 8; r++) {
      var row = rows[r], f = 0;
      for (var i = 0; i < row.length; i++) {
        var ch = row[i];
        if (/\d/.test(ch)) { f += parseInt(ch, 10); continue; }
        var color = ch === ch.toUpperCase() ? WHITE : BLACK;
        var sq = (7 - r) * 16 + f;
        this.board[sq] = mk(color, map[ch.toLowerCase()]);
        if (typeOf(this.board[sq]) === KING) { if (color === WHITE) this.wk = sq; else this.bk = sq; }
        f++;
      }
    }
    this.turn = parts[1] === "b" ? BLACK : WHITE;
    this.castling = 0;
    var c = parts[2] || "-";
    if (c.indexOf("K") >= 0) this.castling |= 1;
    if (c.indexOf("Q") >= 0) this.castling |= 2;
    if (c.indexOf("k") >= 0) this.castling |= 4;
    if (c.indexOf("q") >= 0) this.castling |= 8;
    this.ep = parts[3] && parts[3] !== "-" ? nameSq(parts[3]) : -1;
    this.half = parts[4] ? parseInt(parts[4], 10) : 0;
    this.full = parts[5] ? parseInt(parts[5], 10) : 1;
    this.history = [];
    this.rep = {};
    this.rep[this.key()] = 1;
  };

  Game.prototype.fen = function () {
    var s = "";
    var letters = ".pnbrqk";
    for (var r = 7; r >= 0; r--) {
      var empty = 0;
      for (var f = 0; f < 8; f++) {
        var p = this.board[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        var ch = letters[typeOf(p)];
        s += colorOf(p) === WHITE ? ch.toUpperCase() : ch;
      }
      if (empty) s += empty;
      if (r) s += "/";
    }
    var c = "";
    if (this.castling & 1) c += "K";
    if (this.castling & 2) c += "Q";
    if (this.castling & 4) c += "k";
    if (this.castling & 8) c += "q";
    return s + " " + (this.turn === WHITE ? "w" : "b") + " " + (c || "-") + " " + (this.ep >= 0 ? sqName(this.ep) : "-") + " " + this.half + " " + this.full;
  };

  Game.prototype.key = function () {
    // position key for repetition: piece placement, side, castling, and ep only if an ep capture is possible
    var s = "";
    for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) s += String.fromCharCode(48 + this.board[r * 16 + f]);
    var ep = "-";
    if (this.ep >= 0 && this.epCapturePossible()) ep = String(this.ep);
    return s + this.turn + this.castling + ep;
  };

  Game.prototype.epCapturePossible = function () {
    var us = this.turn;
    var pawn = mk(us, PAWN);
    var dir = us === WHITE ? -16 : 16;
    var a = this.ep + dir - 1, b = this.ep + dir + 1;
    if (!(a & 0x88) && this.board[a] === pawn && fileOf(a) === fileOf(this.ep) - 1) return true;
    if (!(b & 0x88) && this.board[b] === pawn && fileOf(b) === fileOf(this.ep) + 1) return true;
    return false;
  };

  Game.prototype.kingSq = function (color) { return color === WHITE ? this.wk : this.bk; };

  Game.prototype.attacked = function (sq, by) {
    var b = this.board, i, t, p;
    // pawns
    if (by === WHITE) {
      t = sq - 15; if (!(t & 0x88) && b[t] === mk(WHITE, PAWN)) return true;
      t = sq - 17; if (!(t & 0x88) && b[t] === mk(WHITE, PAWN)) return true;
    } else {
      t = sq + 15; if (!(t & 0x88) && b[t] === mk(BLACK, PAWN)) return true;
      t = sq + 17; if (!(t & 0x88) && b[t] === mk(BLACK, PAWN)) return true;
    }
    var kn = mk(by, KNIGHT);
    for (i = 0; i < 8; i++) { t = sq + KNIGHT_D[i]; if (!(t & 0x88) && b[t] === kn) return true; }
    var kg = mk(by, KING);
    for (i = 0; i < 8; i++) { t = sq + KING_D[i]; if (!(t & 0x88) && b[t] === kg) return true; }
    var bq = mk(by, BISHOP), qq = mk(by, QUEEN), rq = mk(by, ROOK);
    for (i = 0; i < 4; i++) {
      t = sq + BISHOP_D[i];
      while (!(t & 0x88)) {
        p = b[t];
        if (p) { if (p === bq || p === qq) return true; break; }
        t += BISHOP_D[i];
      }
    }
    for (i = 0; i < 4; i++) {
      t = sq + ROOK_D[i];
      while (!(t & 0x88)) {
        p = b[t];
        if (p) { if (p === rq || p === qq) return true; break; }
        t += ROOK_D[i];
      }
    }
    return false;
  };

  Game.prototype.inCheck = function (color) {
    if (color === undefined) color = this.turn;
    return this.attacked(this.kingSq(color), color ^ 1);
  };

  function pushPawn(list, from, to, flags, color) {
    var last = color === WHITE ? 7 : 0;
    if (rankOf(to) === last) {
      var promos = [QUEEN, ROOK, BISHOP, KNIGHT];
      for (var i = 0; i < 4; i++) list.push({ from: from, to: to, promo: promos[i], flags: flags | F_PROMO });
    } else list.push({ from: from, to: to, promo: 0, flags: flags });
  }

  Game.prototype.pseudoMoves = function (capturesOnly) {
    var list = [];
    var b = this.board, us = this.turn, them = us ^ 1;
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = b[sq];
      if (!p || colorOf(p) !== us) continue;
      var type = typeOf(p), t, q, i, d;
      if (type === PAWN) {
        var dir = us === WHITE ? 16 : -16;
        var startRank = us === WHITE ? 1 : 6;
        t = sq + dir;
        if (!(t & 0x88) && !b[t]) {
          if (!capturesOnly || rankOf(t) === (us === WHITE ? 7 : 0)) pushPawn(list, sq, t, 0, us);
          if (rankOf(sq) === startRank) {
            q = t + dir;
            if (!b[q] && !capturesOnly) list.push({ from: sq, to: q, promo: 0, flags: F_DOUBLE });
          }
        }
        for (i = -1; i <= 1; i += 2) {
          t = sq + dir + i;
          if (t & 0x88) continue;
          if (fileOf(t) !== fileOf(sq) + i) continue;
          q = b[t];
          if (q && colorOf(q) === them) pushPawn(list, sq, t, F_CAP, us);
          else if (!q && t === this.ep) list.push({ from: sq, to: t, promo: 0, flags: F_CAP | F_EP });
        }
      } else if (type === KNIGHT || type === KING) {
        var deltas = type === KNIGHT ? KNIGHT_D : KING_D;
        for (i = 0; i < 8; i++) {
          t = sq + deltas[i];
          if (t & 0x88) continue;
          q = b[t];
          if (!q) { if (!capturesOnly) list.push({ from: sq, to: t, promo: 0, flags: 0 }); }
          else if (colorOf(q) === them) list.push({ from: sq, to: t, promo: 0, flags: F_CAP });
        }
      } else {
        var dirs = type === BISHOP ? BISHOP_D : type === ROOK ? ROOK_D : KING_D;
        for (i = 0; i < dirs.length; i++) {
          d = dirs[i];
          t = sq + d;
          while (!(t & 0x88)) {
            q = b[t];
            if (!q) { if (!capturesOnly) list.push({ from: sq, to: t, promo: 0, flags: 0 }); }
            else { if (colorOf(q) === them) list.push({ from: sq, to: t, promo: 0, flags: F_CAP }); break; }
            t += d;
          }
        }
      }
    }
    // castling
    if (!capturesOnly) {
      if (us === WHITE && this.kingSq(WHITE) === 4) {
        if ((this.castling & 1) && !b[5] && !b[6] && b[7] === mk(WHITE, ROOK) &&
            !this.attacked(4, BLACK) && !this.attacked(5, BLACK) && !this.attacked(6, BLACK))
          list.push({ from: 4, to: 6, promo: 0, flags: F_KS });
        if ((this.castling & 2) && !b[3] && !b[2] && !b[1] && b[0] === mk(WHITE, ROOK) &&
            !this.attacked(4, BLACK) && !this.attacked(3, BLACK) && !this.attacked(2, BLACK))
          list.push({ from: 4, to: 2, promo: 0, flags: F_QS });
      } else if (us === BLACK && this.kingSq(BLACK) === 116) {
        if ((this.castling & 4) && !b[117] && !b[118] && b[119] === mk(BLACK, ROOK) &&
            !this.attacked(116, WHITE) && !this.attacked(117, WHITE) && !this.attacked(118, WHITE))
          list.push({ from: 116, to: 118, promo: 0, flags: F_KS });
        if ((this.castling & 8) && !b[115] && !b[114] && !b[113] && b[112] === mk(BLACK, ROOK) &&
            !this.attacked(116, WHITE) && !this.attacked(115, WHITE) && !this.attacked(114, WHITE))
          list.push({ from: 116, to: 114, promo: 0, flags: F_QS });
      }
    }
    return list;
  };

  var CASTLE_MASK = new Uint8Array(128).fill(15);
  CASTLE_MASK[4] = 15 & ~3;     // e1
  CASTLE_MASK[0] = 15 & ~2;     // a1
  CASTLE_MASK[7] = 15 & ~1;     // h1
  CASTLE_MASK[116] = 15 & ~12;  // e8
  CASTLE_MASK[112] = 15 & ~8;   // a8
  CASTLE_MASK[119] = 15 & ~4;   // h8

  Game.prototype.make = function (m) {
    var b = this.board, us = this.turn, them = us ^ 1;
    var piece = b[m.from];
    var captured = b[m.to];
    var capSq = m.to;
    if (m.flags & F_EP) {
      capSq = m.to + (us === WHITE ? -16 : 16);
      captured = b[capSq];
      b[capSq] = EMPTY;
    }
    var h = {
      m: m, piece: piece, captured: captured, capSq: capSq,
      castling: this.castling, ep: this.ep, half: this.half, full: this.full,
      wk: this.wk, bk: this.bk, key: null
    };
    b[m.to] = m.promo ? mk(us, m.promo) : piece;
    b[m.from] = EMPTY;
    if (typeOf(piece) === KING) { if (us === WHITE) this.wk = m.to; else this.bk = m.to; }
    if (m.flags & F_KS) {
      if (us === WHITE) { b[5] = b[7]; b[7] = EMPTY; } else { b[117] = b[119]; b[119] = EMPTY; }
    } else if (m.flags & F_QS) {
      if (us === WHITE) { b[3] = b[0]; b[0] = EMPTY; } else { b[115] = b[112]; b[112] = EMPTY; }
    }
    this.castling &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
    this.ep = (m.flags & F_DOUBLE) ? (m.from + m.to) >> 1 : -1;
    if (typeOf(piece) === PAWN || captured) this.half = 0; else this.half++;
    if (us === BLACK) this.full++;
    this.turn = them;
    this.history.push(h);
    var k = this.key();
    h.key = k;
    this.rep[k] = (this.rep[k] || 0) + 1;
    return h;
  };

  Game.prototype.undo = function () {
    var h = this.history.pop();
    if (!h) return null;
    var m = h.m, b = this.board;
    this.rep[h.key]--;
    this.turn ^= 1;
    var us = this.turn;
    b[m.from] = h.piece;
    b[m.to] = EMPTY;
    if (h.captured) b[h.capSq] = h.captured;
    if (m.flags & F_KS) {
      if (us === WHITE) { b[7] = b[5]; b[5] = EMPTY; } else { b[119] = b[117]; b[117] = EMPTY; }
    } else if (m.flags & F_QS) {
      if (us === WHITE) { b[0] = b[3]; b[3] = EMPTY; } else { b[112] = b[115]; b[115] = EMPTY; }
    }
    this.castling = h.castling; this.ep = h.ep; this.half = h.half; this.full = h.full;
    this.wk = h.wk; this.bk = h.bk;
    return m;
  };

  // make move if legal; returns false if illegal
  Game.prototype.makeLegal = function (m) {
    var us = this.turn;
    this.make(m);
    if (this.attacked(this.kingSq(us), us ^ 1)) { this.undo(); return false; }
    return true;
  };

  Game.prototype.legalMoves = function (capturesOnly) {
    var pseudo = this.pseudoMoves(capturesOnly);
    var out = [];
    for (var i = 0; i < pseudo.length; i++) {
      if (this.makeLegal(pseudo[i])) { out.push(pseudo[i]); this.undo(); }
    }
    return out;
  };

  Game.prototype.legalMovesFrom = function (sq) {
    return this.legalMoves().filter(function (m) { return m.from === sq; });
  };

  Game.prototype.findMove = function (from, to, promo) {
    var ms = this.legalMoves();
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m.from === from && m.to === to && (!m.promo || !promo || m.promo === promo)) {
        if (m.promo && !promo) return { needsPromo: true, moves: ms.filter(function (x) { return x.from === from && x.to === to; }) };
        return m;
      }
    }
    return null;
  };

  Game.prototype.insufficientMaterial = function () {
    var minors = [], bishops = [];
    var counts = [0, 0];
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = this.board[sq];
      if (!p) continue;
      var t = typeOf(p);
      if (t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      minors.push({ color: colorOf(p), type: t, sq: sq });
      if (t === BISHOP) bishops.push((fileOf(sq) + rankOf(sq)) & 1);
      counts[colorOf(p)]++;
    }
    if (minors.length === 0) return true; // K vs K
    if (minors.length === 1) return true; // K+minor vs K
    // K+B vs K+B with bishops on same color
    if (minors.length === 2 && bishops.length === 2 && minors[0].color !== minors[1].color && bishops[0] === bishops[1]) return true;
    return false;
  };

  Game.prototype.repetitionCount = function () { return this.rep[this.key()] || 0; };

  // Returns { over, result: 'w'|'b'|'draw'|null, reason, check }
  Game.prototype.status = function () {
    var check = this.inCheck();
    var moves = this.legalMoves();
    if (!moves.length) {
      if (check) return { over: true, result: this.turn === WHITE ? "b" : "w", reason: "checkmate", check: true };
      return { over: true, result: "draw", reason: "stalemate", check: false };
    }
    if (this.half >= 100) return { over: true, result: "draw", reason: "50-move rule", check: check };
    if (this.repetitionCount() >= 3) return { over: true, result: "draw", reason: "threefold repetition", check: check };
    if (this.insufficientMaterial()) return { over: true, result: "draw", reason: "insufficient material", check: check };
    return { over: false, result: null, reason: "", check: check, moves: moves.length };
  };

  var LETTER = ".PNBRQK";
  Game.prototype.san = function (m, legal) {
    var piece = this.board[m.from];
    var type = typeOf(piece);
    var s;
    if (m.flags & F_KS) s = "O-O";
    else if (m.flags & F_QS) s = "O-O-O";
    else {
      s = "";
      var cap = !!(m.flags & F_CAP);
      if (type !== PAWN) {
        s += LETTER[type];
        // disambiguation
        legal = legal || this.legalMoves();
        var same = legal.filter(function (x) { return x.to === m.to && x.from !== m.from; });
        var amb = [];
        for (var i = 0; i < same.length; i++) if (typeOf(this.board[same[i].from]) === type) amb.push(same[i]);
        if (amb.length) {
          var sameFile = amb.some(function (x) { return fileOf(x.from) === fileOf(m.from); });
          var sameRank = amb.some(function (x) { return rankOf(x.from) === rankOf(m.from); });
          if (!sameFile) s += FILES[fileOf(m.from)];
          else if (!sameRank) s += String(rankOf(m.from) + 1);
          else s += sqName(m.from);
        }
      } else if (cap) s += FILES[fileOf(m.from)];
      if (cap) s += "x";
      s += sqName(m.to);
      if (m.promo) s += "=" + LETTER[m.promo];
    }
    this.make(m);
    if (this.inCheck()) s += this.legalMoves().length ? "+" : "#";
    this.undo();
    return s;
  };

  Game.prototype.moveUci = function (m) {
    var L = ".pnbrqk";
    return sqName(m.from) + sqName(m.to) + (m.promo ? L[m.promo] : "");
  };

  Game.prototype.fromUci = function (u) {
    var from = nameSq(u.slice(0, 2)), to = nameSq(u.slice(2, 4));
    var promo = u.length > 4 ? ".pnbrqk".indexOf(u[4]) : 0;
    var ms = this.legalMoves();
    for (var i = 0; i < ms.length; i++) if (ms[i].from === from && ms[i].to === to && (ms[i].promo || 0) === promo) return ms[i];
    return null;
  };

  Game.prototype.perft = function (depth) {
    if (depth === 0) return 1;
    var moves = this.legalMoves();
    if (depth === 1) return moves.length;
    var n = 0;
    for (var i = 0; i < moves.length; i++) {
      this.make(moves[i]);
      n += this.perft(depth - 1);
      this.undo();
    }
    return n;
  };

  Game.prototype.material = function (color) {
    var vals = [0, 1, 3, 3, 5, 9, 0];
    var s = 0;
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = this.board[sq];
      if (p && colorOf(p) === color) s += vals[typeOf(p)];
    }
    return s;
  };

  Game.prototype.clone = function () {
    var g = new Game(this.fen());
    return g;
  };

  var api = {
    Game: Game, START_FEN: START_FEN,
    EMPTY: EMPTY, PAWN: PAWN, KNIGHT: KNIGHT, BISHOP: BISHOP, ROOK: ROOK, QUEEN: QUEEN, KING: KING,
    WHITE: WHITE, BLACK: BLACK,
    F_CAP: F_CAP, F_EP: F_EP, F_DOUBLE: F_DOUBLE, F_KS: F_KS, F_QS: F_QS, F_PROMO: F_PROMO,
    sqName: sqName, nameSq: nameSq, fileOf: fileOf, rankOf: rankOf, typeOf: typeOf, colorOf: colorOf, mk: mk
  };
  root.BCEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : this);
