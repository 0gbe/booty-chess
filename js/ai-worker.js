/* Booty Chess AI worker */
importScripts("engine.js", "ai.js");
self.onmessage = function (e) {
  var d = e.data || {};
  try {
    var g = new self.BCEngine.Game(d.fen);
    var s = new self.BCAI.Searcher();
    var r = s.think(g, d.level);
    if (!r || !r.move) { self.postMessage({ id: d.id, move: null }); return; }
    self.postMessage({ id: d.id, move: g.moveUci(r.move), score: r.score, depth: r.depth, nodes: r.nodes, ms: r.ms });
  } catch (err) {
    self.postMessage({ id: d.id, error: String(err && err.message || err) });
  }
};
