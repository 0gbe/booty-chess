/* Booty Chess — procedural @theb00tyspace chess pieces (canvas, no image assets). */
(function () {
  "use strict";
  var S = window.BISprites;

  var THEME = {
    w: { fill: "#ffd9c2", fill2: "#f4a985", line: "#8a3b26", accent: "#ff5fb0", accent2: "#ffe66d", glow: "rgba(255,140,200,.55)" },
    b: { fill: "#5a3a8c", fill2: "#2c1a52", line: "#120a2a", accent: "#8ff6ff", accent2: "#b6ff6b", glow: "rgba(120,230,255,.45)" }
  };

  function base(c, t, w) {
    c.fillStyle = t.fill2; c.strokeStyle = t.line; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-w, 40); c.lineTo(w, 40); c.lineTo(w - 3, 33); c.lineTo(-w + 3, 33); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = t.accent; c.fillRect(-w + 4, 35.5, 2 * w - 8, 2);
  }

  function pawn(c, t) {
    // mini booty pawn standing on a pedestal
    base(c, t, 20);
    c.fillStyle = t.fill; c.strokeStyle = t.line; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-12, 33); c.quadraticCurveTo(-8, 22, -6, 18); c.lineTo(6, 18); c.quadraticCurveTo(8, 22, 12, 33); c.closePath(); c.fill(); c.stroke();
    c.save(); c.translate(0, -2); c.scale(0.62, 0.62);
    if (S && S.drawBooty) {
      // tint black booty pawns by drawing booty then overlaying? Keep peach booty for both, add a colored collar.
      S.drawBooty(c, 0, 0, 1, { t: 0 });
    }
    c.restore();
    if (t === THEME.b) {
      // night-mode shades: purple tint band + cyan waistband accent
      c.save(); c.globalAlpha = 0.28; c.fillStyle = "#6a3fd0";
      c.beginPath(); c.ellipse(0, -2, 21, 17, 0, 0, Math.PI * 2); c.fill(); c.restore();
      c.fillStyle = "#8ff6ff"; c.fillRect(-14, 14, 28, 2.5);
    }
  }

  function rook(c, t) {
    // TP-fort rook: toilet-paper roll tower
    base(c, t, 22);
    c.fillStyle = t.fill; c.strokeStyle = t.line; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-13, 33); c.lineTo(-11, -8); c.lineTo(11, -8); c.lineTo(13, 33); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = t.fill; c.fillRect(-17, -24, 34, 17); c.strokeRect(-17, -24, 34, 17);
    // crenellations
    c.fillStyle = t.fill2;
    c.fillRect(-17, -24, 34, 4);
    c.fillStyle = t.accent;
    for (var i = 0; i < 3; i++) c.fillRect(-15 + i * 11, -30, 7, 7);
    c.strokeStyle = t.line;
    for (i = 0; i < 3; i++) c.strokeRect(-15 + i * 11, -30, 7, 7);
    // TP sheet lines
    c.strokeStyle = t === THEME.w ? "rgba(138,59,38,.35)" : "rgba(143,246,255,.35)"; c.lineWidth = 1.5;
    for (i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-11, 2 + i * 9); c.lineTo(11, 2 + i * 9); c.stroke(); }
  }

  function knight(c, t) {
    // plunger knight: horse head with a plunger mane
    base(c, t, 22);
    c.fillStyle = t.fill; c.strokeStyle = t.line; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-14, 33); c.lineTo(14, 33); c.lineTo(12, 18);
    c.quadraticCurveTo(20, 8, 18, -4);
    c.lineTo(22, -12); c.lineTo(12, -14);
    c.quadraticCurveTo(8, -30, -4, -32);
    c.lineTo(-8, -38); c.lineTo(-10, -30);
    c.quadraticCurveTo(-22, -22, -20, -8);
    c.lineTo(-10, -6);
    c.quadraticCurveTo(-16, 10, -14, 33);
    c.closePath(); c.fill(); c.stroke();
    // eye
    c.fillStyle = t === THEME.w ? "#3a1a12" : "#8ff6ff";
    c.beginPath(); c.arc(-4, -20, 2.4, 0, Math.PI * 2); c.fill();
    // nostril
    c.beginPath(); c.arc(15, -9, 1.5, 0, Math.PI * 2); c.fill();
    // mane accent
    c.strokeStyle = t.accent; c.lineWidth = 3; c.lineCap = "round";
    c.beginPath(); c.moveTo(-12, -26); c.quadraticCurveTo(-20, -10, -14, 6); c.stroke();
  }

  function bishop(c, t) {
    // soap-bubble bishop
    base(c, t, 21);
    c.fillStyle = t.fill; c.strokeStyle = t.line; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-13, 33); c.quadraticCurveTo(-8, 16, -6, 8); c.lineTo(6, 8); c.quadraticCurveTo(8, 16, 13, 33); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(0, 6, 11, 4, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath();
    c.moveTo(0, -34);
    c.bezierCurveTo(14, -22, 14, -4, 0, 2);
    c.bezierCurveTo(-14, -4, -14, -22, 0, -34);
    c.closePath(); c.fill(); c.stroke();
    // mitre slit
    c.strokeStyle = t.line; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(4, -26); c.lineTo(-5, -12); c.stroke();
    c.fillStyle = t.accent; c.beginPath(); c.arc(0, -36, 3.5, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = "rgba(255,255,255,.45)"; c.beginPath(); c.ellipse(-5, -20, 2.5, 5, 0.3, 0, Math.PI * 2); c.fill();
  }

  function queen(c, t) {
    base(c, t, 24);
    c.fillStyle = t.fill; c.strokeStyle = t.line; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-15, 33); c.quadraticCurveTo(-9, 12, -10, -2); c.lineTo(10, -2); c.quadraticCurveTo(9, 12, 15, 33); c.closePath(); c.fill(); c.stroke();
    c.beginPath();
    c.moveTo(-16, -4); c.lineTo(-19, -28); c.lineTo(-9, -14); c.lineTo(-5, -32); c.lineTo(0, -16);
    c.lineTo(5, -32); c.lineTo(9, -14); c.lineTo(19, -28); c.lineTo(16, -4);
    c.closePath(); c.fill(); c.stroke();
    var pts = [[-19, -28], [-5, -32], [5, -32], [19, -28], [0, -16]];
    c.fillStyle = t.accent2;
    pts.forEach(function (p) { c.beginPath(); c.arc(p[0], p[1] - 1, 3, 0, Math.PI * 2); c.fill(); c.stroke(); });
    c.fillStyle = t.accent; c.fillRect(-12, 2, 24, 3);
  }

  function king(c, t) {
    base(c, t, 24);
    c.fillStyle = t.fill; c.strokeStyle = t.line; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-15, 33); c.quadraticCurveTo(-9, 12, -10, -4); c.lineTo(10, -4); c.quadraticCurveTo(9, 12, 15, 33); c.closePath(); c.fill(); c.stroke();
    c.beginPath();
    c.moveTo(-15, -6); c.quadraticCurveTo(-18, -24, -8, -22); c.quadraticCurveTo(0, -30, 8, -22); c.quadraticCurveTo(18, -24, 15, -6);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = t.accent; c.fillRect(-13, -8, 26, 3);
    // cross
    c.fillStyle = t.accent2; c.strokeStyle = t.line; c.lineWidth = 1.6;
    c.fillRect(-2.5, -42, 5, 16); c.strokeRect(-2.5, -42, 5, 16);
    c.fillRect(-8, -38, 16, 5); c.strokeRect(-8, -38, 16, 5);
  }

  var DRAW = { 1: pawn, 2: knight, 3: bishop, 4: rook, 5: queen, 6: king };

  // Draw a piece centered at (x, y). size = square size in px. Piece art spans about 88 units tall.
  function drawPiece(c, type, color, x, y, size, opts) {
    var t = color === 0 || color === "w" ? THEME.w : THEME.b;
    var s = size / 92;
    c.save();
    c.translate(x, y + size * 0.02);
    c.scale(s, s);
    c.shadowColor = t.glow; c.shadowBlur = 8;
    DRAW[type](c, t);
    c.restore();
  }

  window.BCPieces = { drawPiece: drawPiece, THEME: THEME };
})();
