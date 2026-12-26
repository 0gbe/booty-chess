/* Booty Chess — AI search: iterative-deepening negamax alpha-beta + quiescence, MVV-LVA, PST, endgame king. */
(function (root) {
  "use strict";
  var E = root.BCEngine;
  if (!E && typeof require !== "undefined") E = require("./engine.js");
  var PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  var VAL = [0, 100, 320, 330, 500, 900, 20000];
  var MATE = 100000, INF = 1000000;

  // Piece-square tables from White's perspective, rank 8 first (index 0 = a8 ... 63 = h1)
  var PST = [];
  PST[PAWN] = [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 20, 20,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0];
  PST[KNIGHT] = [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50];
  PST[BISHOP] = [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20];
  PST[ROOK] = [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0];
  PST[QUEEN] = [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20];
  var KING_MID = [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20];
  var KING_END = [
    -50,-40,-30,-20,-20,-30,-40,-50,
    -30,-20,-10,  0,  0,-10,-20,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-30,  0,  0,  0,  0,-30,-30,
    -50,-30,-30,-30,-30,-30,-30,-50];

  function pstIndex(sq, color) {
    var f = sq & 7, r = sq >> 4;
    return color === 0 ? (7 - r) * 8 + f : r * 8 + f;
  }

  // Static evaluation from the side-to-move's perspective.
  function evaluate(g) {
    var b = g.board;
    var score = [0, 0];
    var phase = 0; // non-pawn material for endgame detection
    var pawns = [[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]];
    var bishops = [0, 0];
    var pieces = [];
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = b[sq];
      if (!p) continue;
      var t = p & 7, c = p >> 3;
      pieces.push(sq);
      if (t === PAWN) pawns[c][sq & 7]++;
      if (t === BISHOP) bishops[c]++;
      if (t !== PAWN && t !== KING) phase += VAL[t];
    }
    var endgame = phase <= 2600;
    for (var i = 0; i < pieces.length; i++) {
      sq = pieces[i]; p = b[sq]; t = p & 7; c = p >> 3;
      var idx = pstIndex(sq, c);
      var s = VAL[t];
      if (t === KING) s += endgame ? KING_END[idx] : KING_MID[idx];
      else s += PST[t][idx];
      if (t === PAWN) {
        var f = sq & 7, r = sq >> 4;
        // passed pawn bonus
        var passed = true;
        var rr, ff;
        if (c === 0) {
          for (rr = r + 1; rr < 8 && passed; rr++) for (ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) if (b[rr * 16 + ff] === ((1 << 3) | PAWN)) { passed = false; break; }
          if (passed) s += 10 + r * r * 3;
        } else {
          for (rr = r - 1; rr >= 0 && passed; rr--) for (ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) if (b[rr * 16 + ff] === PAWN) { passed = false; break; }
          if (passed) s += 10 + (7 - r) * (7 - r) * 3;
        }
        if (pawns[c][f] > 1) s -= 12; // doubled
        if ((f === 0 || pawns[c][f - 1] === 0) && (f === 7 || pawns[c][f + 1] === 0)) s -= 15; // isolated
      }
      score[c] += s;
    }
    if (bishops[0] >= 2) score[0] += 30;
    if (bishops[1] >= 2) score[1] += 30;
    var v = score[g.turn] - score[g.turn ^ 1];
    return v;
  }

  function orderScore(g, m) {
    var s = 0;
    var victim = g.board[m.to];
    if (m.flags & E.F_EP) victim = PAWN;
    if (victim) s += 10000 + 10 * VAL[victim & 7] - VAL[g.board[m.from] & 7];
    if (m.promo) s += 9000 + VAL[m.promo];
    if (m.flags & (E.F_KS | E.F_QS)) s += 60;
    return s;
  }
  function sortMoves(g, moves, ttMove) {
    var scored = moves.map(function (m) {
      var s = orderScore(g, m);
      if (ttMove && m.from === ttMove.from && m.to === ttMove.to && m.promo === ttMove.promo) s += 1000000;
      return { m: m, s: s };
    });
    scored.sort(function (a, b) { return b.s - a.s; });
    return scored.map(function (x) { return x.m; });
  }

  function Searcher(opts) {
    opts = opts || {};
    this.nodes = 0;
    this.deadline = 0;
    this.stopped = false;
    this.killers = [];
    this.now = opts.now || function () { return Date.now(); };
  }

  Searcher.prototype.checkTime = function () {
    if ((this.nodes & 1023) === 0 && this.now() >= this.deadline) this.stopped = true;
  };

  Searcher.prototype.quiesce = function (g, alpha, beta, ply) {
    this.nodes++;
    this.checkTime();
    if (this.stopped) return 0;
    var inCheck = g.inCheck();
    var stand = evaluate(g);
    var moves;
    if (inCheck) {
      // in check: search every evasion; no evasion = checkmate
      moves = g.legalMoves();
      if (!moves.length) return -MATE + ply;
      stand = -INF;
    } else {
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      if (ply > 24) return alpha;
      moves = g.legalMoves(true);
      if (!moves.length && !g.legalMoves().length) return 0; // stalemate
    }
    moves = sortMoves(g, moves);
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      // delta pruning
      var victim = g.board[m.to] ? VAL[g.board[m.to] & 7] : (m.flags & E.F_EP ? 100 : 0);
      if (!inCheck && !m.promo && stand + victim + 200 < alpha) continue;
      g.make(m);
      var s = -this.quiesce(g, -beta, -alpha, ply + 1);
      g.undo();
      if (this.stopped) return 0;
      if (s >= beta) return beta;
      if (s > alpha) alpha = s;
    }
    return alpha;
  };

  Searcher.prototype.negamax = function (g, depth, alpha, beta, ply) {
    this.nodes++;
    this.checkTime();
    if (this.stopped) return 0;
    if (ply > 0 && (g.half >= 100 || g.repetitionCount() >= 3)) return 0;
    if (depth <= 0) return this.quiesce(g, alpha, beta, ply);
    var moves = g.legalMoves();
    if (!moves.length) return g.inCheck() ? -MATE + ply : 0;
    moves = sortMoves(g, moves);
    var best = -INF;
    for (var i = 0; i < moves.length; i++) {
      g.make(moves[i]);
      var s = -this.negamax(g, depth - 1, -beta, -alpha, ply + 1);
      g.undo();
      if (this.stopped) return 0;
      if (s > best) best = s;
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    return best;
  };

  // levels: rookie, club, master, grandmaster
  var LEVELS = {
    rookie: { depth: 1, time: 250, noise: 140, blunder: 0.35 },
    club: { depth: 3, time: 700, noise: 25, blunder: 0.05 },
    master: { depth: 4, time: 1500, noise: 0, blunder: 0 },
    grandmaster: { depth: 6, time: 3000, noise: 0, blunder: 0 }
  };

  Searcher.prototype.think = function (g, level, rng) {
    var L = LEVELS[level] || LEVELS.club;
    rng = rng || Math.random;
    var start = this.now();
    this.deadline = start + L.time;
    this.stopped = false;
    this.nodes = 0;
    var rootMoves = g.legalMoves();
    if (!rootMoves.length) return null;
    rootMoves = sortMoves(g, rootMoves);
    var bestMove = rootMoves[0];
    var bestScore = 0;
    var scoredRoot = null;
    var completedDepth = 0;
    for (var depth = 1; depth <= L.depth; depth++) {
      var alpha = -INF, beta = INF;
      var localBest = null, localScore = -INF;
      var scores = [];
      var ordered = bestMove ? [bestMove].concat(rootMoves.filter(function (m) { return m !== bestMove; })) : rootMoves;
      var aborted = false;
      for (var i = 0; i < ordered.length; i++) {
        var m = ordered[i];
        g.make(m);
        var s;
        if (i === 0) s = -this.negamax(g, depth - 1, -beta, -alpha, 1);
        else {
          s = -this.negamax(g, depth - 1, -alpha - 1, -alpha, 1);
          if (!this.stopped && s > alpha) s = -this.negamax(g, depth - 1, -beta, -alpha, 1);
        }
        g.undo();
        if (this.stopped) { aborted = true; break; }
        scores.push({ m: m, s: s });
        if (s > localScore) { localScore = s; localBest = m; }
        if (s > alpha) alpha = s;
      }
      if (aborted) break;
      bestMove = localBest;
      bestScore = localScore;
      scoredRoot = scores;
      completedDepth = depth;
      // order for next iteration
      scores.sort(function (a, b) { return b.s - a.s; });
      rootMoves = scores.map(function (x) { return x.m; });
      if (Math.abs(bestScore) > MATE - 100) break;
      if (this.now() - start > L.time * 0.5) break;
    }
    // difficulty noise / blunders
    if (scoredRoot && scoredRoot.length > 1 && (L.noise || L.blunder)) {
      if (L.blunder && rng() < L.blunder) {
        var pick = scoredRoot[Math.floor(rng() * scoredRoot.length)];
        // don't pick a move that gets mated if avoidable
        var safe = scoredRoot.filter(function (x) { return x.s > -MATE + 200; });
        if (safe.length) pick = safe[Math.floor(rng() * safe.length)];
        bestMove = pick.m; bestScore = pick.s;
      } else if (L.noise) {
        var best2 = null, bs = -INF;
        scoredRoot.forEach(function (x) {
          var v = x.s + (rng() * 2 - 1) * L.noise;
          if (v > bs) { bs = v; best2 = x; }
        });
        bestMove = best2.m; bestScore = best2.s;
      }
    }
    return { move: bestMove, score: bestScore, depth: completedDepth, nodes: this.nodes, ms: this.now() - start };
  };

  var api = { Searcher: Searcher, LEVELS: LEVELS, evaluate: evaluate, MATE: MATE };
  root.BCAI = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : this);
