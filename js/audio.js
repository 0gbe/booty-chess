/* Booty Chess — synthesized Web Audio SFX (no audio files). */
(function () {
  "use strict";
  var ctx = null, master = null, comp = null, noiseBuf = null;
  var muted = false;
  try { muted = localStorage.getItem("bootyChessMuted") === "1"; } catch (e) {}
  var unlocked = false;
  var stats = { played: 0, last: "" };

  function makeNoise(c) {
    var len = Math.floor(c.sampleRate * 1.0);
    var b = c.createBuffer(1, len, c.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function init() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 20; comp.ratio.value = 6;
      comp.attack.value = 0.003; comp.release.value = 0.2;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.8;
      comp.connect(master); master.connect(ctx.destination);
      noiseBuf = makeNoise(ctx);
    } catch (e) { ctx = null; }
    return ctx;
  }

  // iOS Safari unlock: must happen inside a user gesture.
  function unlock() {
    init();
    if (!ctx) return;
    if (ctx.state !== "running") { try { ctx.resume(); } catch (e) {} }
    if (!unlocked) {
      try {
        var s = ctx.createBufferSource();
        s.buffer = ctx.createBuffer(1, 1, 22050);
        s.connect(ctx.destination); s.start(0);
        unlocked = true;
      } catch (e) {}
    }
  }
  ["touchend", "touchstart", "pointerdown", "mousedown", "keydown", "click"].forEach(function (ev) {
    window.addEventListener(ev, unlock, { passive: true, capture: true });
  });

  function ok() { return ctx && !muted; }
  function now() { return ctx.currentTime; }

  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  function osc(type, f0, f1, t, dur, peak, dest) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, 0.006, peak, dur);
    o.connect(g); g.connect(dest || comp);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  function noise(t, dur, peak, filterType, f0, f1, q) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = filterType || "lowpass"; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    var g = ctx.createGain(); env(g, t, 0.004, peak, dur);
    s.connect(f); f.connect(g); g.connect(comp);
    s.start(t); s.stop(t + dur + 0.05);
  }

  function count(name) { stats.played++; stats.last = name; }

  var A = {
    unlock: unlock,
    get ready() { return !!ctx; },
    get state() { return ctx ? ctx.state : "none"; },
    get muted() { return muted; },
    get stats() { return stats; },
    setMuted: function (m) {
      muted = !!m;
      try { localStorage.setItem("bootyChessMuted", muted ? "1" : "0"); } catch (e) {}
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, now(), 0.02);
      return muted;
    },
    toggleMute: function () { return A.setMuted(!muted); },

    // warm "poot/plop" shot with slight pitch randomization
    shoot: function (kind) {
      if (!ok()) return; count("shoot");
      var t = now(), r = 0.9 + Math.random() * 0.2;
      if (kind === "mega") {
        osc("sawtooth", 140 * r, 60, t, 0.32, 0.22);
        osc("sine", 90 * r, 40, t, 0.36, 0.35);
        noise(t, 0.25, 0.18, "lowpass", 900, 200);
      } else {
        osc("sine", 260 * r, 95 * r, t, 0.13, 0.32);
        osc("triangle", 520 * r, 180 * r, t, 0.07, 0.08);
        noise(t, 0.08, 0.10, "bandpass", 700 * r, 300, 2);
      }
    },
    splat: function (big) {
      if (!ok()) return; count("splat");
      var t = now(), r = 0.85 + Math.random() * 0.3;
      noise(t, big ? 0.32 : 0.16, big ? 0.4 : 0.28, "lowpass", 2400 * r, 250);
      osc("sine", 180 * r, 55, t, big ? 0.3 : 0.14, 0.3);
      if (big) noise(t + 0.05, 0.3, 0.2, "highpass", 3000, 6000);
    },
    enemyShot: function (kind) {
      if (!ok()) return; count("enemyShot");
      var t = now();
      if (kind === "bubble") { osc("sine", 500, 1100, t, 0.12, 0.08); }
      else if (kind === "plunger") { osc("square", 180, 120, t, 0.1, 0.06); noise(t, 0.08, 0.08, "lowpass", 600, 200); }
      else { noise(t, 0.14, 0.1, "bandpass", 1800, 700, 3); osc("sine", 900, 400, t, 0.1, 0.05); }
    },
    march: function (step) {
      if (!ok()) return; count("march");
      var notes = [110, 98, 87.3, 82.4];
      var f = notes[step % 4];
      var t = now();
      osc("square", f, f, t, 0.11, 0.09);
      osc("triangle", f / 2, f / 2, t, 0.12, 0.16);
    },
    ufo: function () {
      if (!ok()) return null; count("ufo");
      var t = now();
      var o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = 620;
      lfo.type = "sine"; lfo.frequency.value = 7; lg.gain.value = 140;
      lfo.connect(lg); lg.connect(o.frequency);
      g.gain.value = 0.05;
      o.connect(g); g.connect(comp);
      o.start(t); lfo.start(t);
      return { stop: function () { try { var n = now(); g.gain.setTargetAtTime(0.0001, n, 0.05); o.stop(n + 0.3); lfo.stop(n + 0.3); } catch (e) {} } };
    },
    ufoHit: function () {
      if (!ok()) return; count("ufoHit");
      var t = now();
      [660, 880, 1320].forEach(function (f, i) { osc("triangle", f, f * 1.5, t + i * 0.06, 0.14, 0.16); });
    },
    powerup: function () {
      if (!ok()) return; count("powerup");
      var t = now();
      [523, 659, 784, 1046, 1318].forEach(function (f, i) { osc("square", f, f, t + i * 0.05, 0.1, 0.07); });
    },
    crunch: function () {
      if (!ok()) return; count("crunch");
      var t = now();
      noise(t, 0.09, 0.22, "bandpass", 1500, 500, 1.5);
    },
    shield: function () {
      if (!ok()) return; count("shield");
      var t = now();
      osc("sine", 300, 900, t, 0.4, 0.14);
      [1200, 1500].forEach(function (f, i) { osc("triangle", f, f, t + 0.1 + i * 0.08, 0.2, 0.06); });
    },
    playerHit: function () {
      if (!ok()) return; count("playerHit");
      var t = now();
      osc("sawtooth", 400, 60, t, 0.5, 0.22);
      noise(t, 0.4, 0.25, "lowpass", 1800, 120);
    },
    fanfare: function () {
      if (!ok()) return; count("fanfare");
      var t = now();
      [392, 523, 659, 784, 659, 784, 1046].forEach(function (f, i) {
        osc("square", f, f, t + i * 0.09, 0.16, 0.08);
        osc("triangle", f / 2, f / 2, t + i * 0.09, 0.16, 0.1);
      });
    },
    bossAlarm: function () {
      if (!ok()) return; count("bossAlarm");
      var t = now();
      for (var i = 0; i < 4; i++) {
        osc("sawtooth", 220, 440, t + i * 0.3, 0.15, 0.1);
        osc("sawtooth", 440, 220, t + i * 0.3 + 0.15, 0.15, 0.1);
      }
    },
    bossHit: function () {
      if (!ok()) return; count("bossHit");
      var t = now();
      osc("square", 150, 90, t, 0.08, 0.1);
      noise(t, 0.08, 0.15, "lowpass", 1200, 300);
    },
    explosion: function () {
      if (!ok()) return; count("explosion");
      var t = now();
      noise(t, 0.9, 0.5, "lowpass", 3000, 80);
      osc("sine", 120, 30, t, 0.8, 0.4);
      [523, 659, 784, 1046, 1318, 1568].forEach(function (f, i) { osc("triangle", f, f, t + 0.3 + i * 0.07, 0.2, 0.07); });
    },
    gameOver: function () {
      if (!ok()) return; count("gameOver");
      var t = now();
      [330, 294, 262, 196, 165].forEach(function (f, i) { osc("triangle", f, f * 0.97, t + i * 0.18, 0.3, 0.16); });
    },
    click: function () {
      if (!ok()) return; count("click");
      osc("square", 700, 900, now(), 0.06, 0.06);
    },
    bomb: function () {
      if (!ok()) return; count("bomb");
      var t0 = now();
      osc("sawtooth", 180, 40, t0, 0.55, 0.22);
      noise(t0, 0.5, 0.25, "lowpass", 900, 120, 0.7);
    },
    fever: function () {
      if (!ok()) return; count("fever");
      var t0 = now();
      [523, 659, 784, 1046, 1318, 1568].forEach(function (f, i) { osc("square", f, f * 1.01, t0 + i * 0.05, 0.12, 0.07); });
    },
    graze: function () {
      if (!ok()) return; count("graze");
      osc("triangle", 1400, 1900, now(), 0.08, 0.05);
    },
    extraLife: function () {
      if (!ok()) return; count("extraLife");
      var t = now();
      [784, 988, 1175, 1568].forEach(function (f, i) { osc("square", f, f, t + i * 0.07, 0.12, 0.07); });
    }
  };
  window.BIAudio = A;
})();

/* Booty Chess — extra chess SFX built on the same synth helpers. */
(function () {
  "use strict";
  var A = window.BIAudio;
  if (!A) return;
  // The helpers above are private, so chess sounds are layered from existing public sounds
  // plus a tiny dedicated synth that shares the same mute flag.
  var ctx = null, out = null;
  function ac() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain();
    out.connect(ctx.destination);
    return ctx;
  }
  function tone(type, f0, f1, delay, dur, peak) {
    if (A.muted) return;
    var c = ac(); if (!c) return;
    if (c.state !== "running") { try { c.resume(); } catch (e) {} }
    var t = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function nz(delay, dur, peak, freq) {
    if (A.muted) return;
    var c = ac(); if (!c) return;
    var len = Math.floor(c.sampleRate * dur);
    var b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = c.createBufferSource(); s.buffer = b;
    var f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 1.2;
    var g = c.createGain(); g.gain.value = peak;
    s.connect(f); f.connect(g); g.connect(out);
    s.start(c.currentTime + delay);
  }
  A.chess = {
    move: function () { nz(0, 0.06, 0.35, 900); tone("triangle", 320, 180, 0, 0.08, 0.18); },
    capture: function () { nz(0, 0.16, 0.5, 1400); tone("sine", 220, 60, 0, 0.18, 0.3); tone("square", 140, 70, 0.02, 0.1, 0.06); },
    check: function () { tone("square", 880, 880, 0, 0.09, 0.08); tone("square", 1175, 1175, 0.1, 0.12, 0.08); },
    castle: function () { tone("triangle", 300, 300, 0, 0.08, 0.16); tone("triangle", 400, 400, 0.09, 0.08, 0.16); nz(0, 0.05, 0.25, 800); },
    promote: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone("square", f, f, i * 0.06, 0.12, 0.07); }); },
    select: function () { tone("sine", 900, 1200, 0, 0.05, 0.06); },
    illegal: function () { tone("sawtooth", 160, 110, 0, 0.14, 0.08); },
    start: function () { [392, 523, 659].forEach(function (f, i) { tone("square", f, f, i * 0.08, 0.12, 0.06); }); },
    win: function () { A.fanfare(); [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone("triangle", f, f, i * 0.1, 0.22, 0.1); }); },
    lose: function () { A.gameOver(); },
    draw: function () { tone("triangle", 440, 440, 0, 0.2, 0.12); tone("triangle", 440, 440, 0.25, 0.3, 0.12); },
    tick: function () { tone("square", 1500, 1500, 0, 0.03, 0.03); }
  };
})();
