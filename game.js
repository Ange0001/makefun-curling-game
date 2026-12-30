"use strict";
/* =====================================================================
   House Party Curling
   A complete, self-contained curling game. No libraries, no network,
   no image or audio files: the ice, stones and sounds are all drawn /
   synthesised procedurally, so it runs offline straight from file://.

   Layout of this file:
     1. Geometry & tuning constants
     2. Pure physics core (also exported for Node tests)
     3. Scoring
     4. AI shot selection (searches simulated outcomes)
     5. Procedural audio (WebAudio)
     6. Rendering (canvas)
     7. Game flow, input and UI wiring
   ===================================================================== */

/* ---------------- 1. Geometry & tuning ---------------- */

var W = 1080, H = 600;                       // canvas size (CSS pixels)
var SHEET = { x: 36, y: 78, w: 1008, h: 444 };
var CENTER_Y = SHEET.y + SHEET.h / 2;        // 300
var RELEASE = { x: 128, y: CENTER_Y };       // where stones are delivered
var TEE = { x: 872, y: CENTER_Y };           // centre of the house
var HOUSE_R = 148;                           // outer (12-foot) ring radius
var RINGS = [                                // radius, colour, from outside in
  { r: HOUSE_R, c: "#2b6cb8" },
  { r: 99,      c: "#f4f8fc" },
  { r: 50,      c: "#d63a2a" },
  { r: 15,      c: "#f4f8fc" }
];
var HOG_X = 580;                             // far hog line
var BACK_X = TEE.x + HOUSE_R;                // back line (tangent to house)
var SIDE_TOP = SHEET.y + 6, SIDE_BOT = SHEET.y + SHEET.h - 6;
var STONE_R = 17;
var FRICTION = 70;                           // ice deceleration, px/s^2
var CURL_K = 2900;                           // lateral accel = spin*CURL_K/(speed+90)
var RESTITUTION = 0.92;                      // stone-on-stone bounciness
var STONES_PER_END = 8;
var TEAMS = {
  you: { name: "You", handle: "#e8452c", handleLight: "#ff7a5c", handleDark: "#a82a16" },
  ai:  { name: "AI",  handle: "#f5b921", handleLight: "#ffd34d", handleDark: "#b57f08" }
};
var DIFFICULTY = {
  easy:   { label: "Easy",   angleSigma: 0.016, speedSigma: 0.045 },
  normal: { label: "Normal", angleSigma: 0.008, speedSigma: 0.022 },
  hard:   { label: "Hard",   angleSigma: 0.0035, speedSigma: 0.009 }
};

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function dist(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }
function otherTeam(t) { return t === "you" ? "ai" : "you"; }
/* Power 0..100 <-> release speed. Draw weight (stops on the tee) is ~41. */
function powerToSpeed(p) { return 150 + Math.pow(clamp(p, 0, 100) / 100, 1.15) * 500; }
function speedToPower(v) { return clamp(Math.pow(clamp((v - 150) / 500, 0, 1), 1 / 1.15) * 100, 0, 100); }
/* Speed needed to slide exactly `d` px and stop (no sweeping). */
function speedForDistance(d) { return Math.sqrt(2 * FRICTION * Math.max(d, 0)); }
/* Deterministic per-stone speckle seed so granite looks stable frame to frame. */
function seededRand(seed) {
  var s = seed >>> 0;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function gauss() { // approx standard normal
  return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
}

/* ---------------- 2. Physics core ----------------
   Stones are plain objects: {x,y,vx,vy,spin,team,active,angle,id}.
   stepPhysics advances every active stone by dt. `sweep` is
   {team, intensity} or null: sweeping only helps the delivered stone
   of that team (the one flagged `delivered`). Returns collision events.
------------------------------------------------------------------- */

function makeStone(team, x, y, id) {
  return {
    id: id || 0, team: team, x: x, y: y, vx: 0, vy: 0,
    spin: 0, angle: Math.random() * Math.PI * 2,
    active: true, delivered: false, outReason: null
  };
}
function cloneStones(stones) {
  return stones.map(function (s) {
    return { id: s.id, team: s.team, x: s.x, y: s.y, vx: s.vx, vy: s.vy,
             spin: s.spin, angle: s.angle, active: s.active,
             delivered: !!s.delivered, outReason: s.outReason || null };
  });
}
function speedOf(s) { return Math.sqrt(s.vx * s.vx + s.vy * s.vy); }
function anyMoving(stones) {
  for (var i = 0; i < stones.length; i++)
    if (stones[i].active && speedOf(stones[i]) > 0.5) return true;
  return false;
}

function stepPhysics(stones, dt, sweep) {
  var events = [];
  var i, j, s;
  for (i = 0; i < stones.length; i++) {
    s = stones[i];
    if (!s.active) continue;
    var sp = speedOf(s);
    if (sp > 0) {
      var sweeping = !!(sweep && s.delivered && s.team === sweep.team && sweep.intensity > 0.02);
      var inten = sweeping ? clamp(sweep.intensity, 0, 1) : 0;
      // Curl: lateral acceleration, stronger as the stone slows.
      if (s.spin !== 0 && sp > 4) {
        var lat = s.spin * CURL_K / (sp + 90) * (1 - 0.62 * inten);
        var px = -s.vy / sp, py = s.vx / sp;      // perpendicular, right of travel (+y is down-screen)
        // spin > 0 curls to the right of the direction of travel
        s.vx += px * lat * dt;
        s.vy += py * lat * dt;
      }
      // Friction (sweeping melts a slicker path: less friction).
      var dec = FRICTION * (1 - 0.45 * inten) * dt;
      var nsp = Math.max(0, sp - dec);
      if (nsp < 2.2) nsp = 0;                       // settle threshold
      var k = sp > 0 ? nsp / sp : 0;
      s.vx *= k; s.vy *= k;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle += s.spin * dt * (0.35 + sp / 260);   // visible handle rotation
      if (nsp === 0) s.spin = 0;
    }
    // Out of play: side lines and back line remove a stone immediately.
    if (s.y - STONE_R < SIDE_TOP || s.y + STONE_R > SIDE_BOT) {
      s.active = false; s.outReason = "side"; s.vx = s.vy = 0;
      events.push({ type: "out", stone: s, reason: "side" });
    } else if (s.x - STONE_R > BACK_X) {
      s.active = false; s.outReason = "back"; s.vx = s.vy = 0;
      events.push({ type: "out", stone: s, reason: "back" });
    } else if (s.x + STONE_R < SHEET.x) {
      s.active = false; s.outReason = "back"; s.vx = s.vy = 0;
      events.push({ type: "out", stone: s, reason: "back" });
    }
  }
  // Stone-stone collisions: equal masses, near-elastic.
  for (i = 0; i < stones.length; i++) {
    var a = stones[i];
    if (!a.active) continue;
    for (j = i + 1; j < stones.length; j++) {
      var b = stones[j];
      if (!b.active) continue;
      var dx = b.x - a.x, dy = b.y - a.y;
      var d2 = dx * dx + dy * dy, minD = STONE_R * 2;
      if (d2 >= minD * minD || d2 === 0) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      var overlap = (minD - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      var rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rvn < 0) {
        var impulse = -(1 + RESTITUTION) * rvn / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // A whisper of spin transfer keeps struck stones lively.
        b.spin = clamp(b.spin + a.spin * 0.25, -1, 1);
        a.spin *= 0.55;
        events.push({ type: "hit", a: a, b: b, strength: Math.abs(rvn) });
      }
    }
  }
  return events;
}

/* After everything stops: hog-line rule (simplified, see help). */
function applyHogRule(stones) {
  var removed = [];
  stones.forEach(function (s) {
    if (s.active && s.x - STONE_R < HOG_X) {
      s.active = false; s.outReason = "hog"; s.vx = s.vy = 0;
      removed.push(s);
    }
  });
  return removed;
}

/* Free guard zone (simplified): during the first five stones of an end,
   an opponent stone sitting between the hog line and the house may not
   be removed from play. If it is, it is replaced and the delivered
   stone is removed instead. `before` is a snapshot from before the shot. */
function applyFreeGuardRule(stones, before, delivered, team, deliveredCountBefore) {
  if (deliveredCountBefore >= 5) return false;
  var foe = otherTeam(team), violated = false;
  before.forEach(function (b) {
    if (b.team !== foe || !b.active) return;
    var inGuardZone = b.x >= HOG_X && b.x < TEE.x &&
                      dist(b.x, b.y, TEE.x, TEE.y) > HOUSE_R + STONE_R;
    if (!inGuardZone) return;
    var now = null;
    stones.forEach(function (s) { if (s.id === b.id) now = s; });
    if (now && !now.active) {
      now.active = true; now.x = b.x; now.y = b.y;
      now.vx = 0; now.vy = 0; now.outReason = null;
      violated = true;
    }
  });
  if (violated && delivered) {
    delivered.active = false; delivered.outReason = "fgz";
    delivered.vx = 0; delivered.vy = 0;
  }
  return violated;
}

/* Simulate one delivered stone to rest. Pure: inputs are cloned.
   shot = {team, angle, speed, spin}; opts.deliveredCount is how many
   stones have already been delivered this end (for the guard rule).
   Returns final stones, the delivered stone's path, first collision
   info and removal events.                                            */
function simulateShot(stones, shot, wantPath, opts) {
  var before = cloneStones(stones);
  var sim = cloneStones(stones);
  sim.forEach(function (s) { s.delivered = false; });
  var stone = makeStone(shot.team, RELEASE.x, RELEASE.y, 999);
  stone.vx = Math.cos(shot.angle) * shot.speed;
  stone.vy = Math.sin(shot.angle) * shot.speed;
  stone.spin = shot.spin;
  stone.delivered = true;
  sim.push(stone);
  var path = wantPath ? [{ x: stone.x, y: stone.y }] : null;
  var firstHit = null, hits = 0, t = 0, dt = 1 / 120, lastMark = 0;
  while (t < 20 && anyMoving(sim)) {
    var evs = stepPhysics(sim, dt, null);
    t += dt;
    for (var i = 0; i < evs.length; i++) {
      if (evs[i].type === "hit") {
        hits++;
        if (!firstHit) {
          var other = evs[i].a === stone ? evs[i].b : evs[i].a;
          firstHit = { x: stone.x, y: stone.y, target: { x: other.x, y: other.y, team: other.team } };
        }
      }
    }
    if (path && t - lastMark > 0.09) { path.push({ x: stone.x, y: stone.y }); lastMark = t; }
    if (!stone.active && !anyMoving(sim)) break;
  }
  if (path) path.push({ x: stone.x, y: stone.y });
  var hogRemoved = applyHogRule(sim);
  var fgz = applyFreeGuardRule(sim, before, stone, shot.team,
                               (opts && opts.deliveredCount) || 0);
  return { stones: sim, delivered: stone, path: path, firstHit: firstHit,
           hits: hits, hogRemoved: hogRemoved, fgzViolation: fgz, duration: t };
}

/* ---------------- 3. Scoring ---------------- */

function houseStones(stones) {
  return stones.filter(function (s) {
    return s.active && dist(s.x, s.y, TEE.x, TEE.y) <= HOUSE_R + STONE_R;
  }).map(function (s) {
    return { stone: s, d: dist(s.x, s.y, TEE.x, TEE.y) };
  }).sort(function (a, b) { return a.d - b.d; });
}
/* Returns {team, points} — team null for a blank end. */
function scoreEnd(stones) {
  var inHouse = houseStones(stones);
  if (!inHouse.length) return { team: null, points: 0, counting: [] };
  var best = inHouse[0].stone.team;
  var counting = [];
  for (var i = 0; i < inHouse.length; i++) {
    if (inHouse[i].stone.team !== best) break;
    counting.push(inHouse[i].stone);
  }
  return { team: best, points: counting.length, counting: counting };
}

/* ---------------- 4. AI ----------------
   The AI generates candidate shots (draws, guards, takeouts, freezes),
   simulates each one with the real physics, scores the resulting
   position, refines around the best, then adds execution error based
   on difficulty. It plays a recognisably curling-shaped game.
------------------------------------------------------------------- */

function evaluatePosition(stones, team) {
  var foe = otherTeam(team);
  var res = scoreEnd(stones);
  var value = 0;
  // Diminishing returns per extra point: protecting a count of two can
  // be worth more than gambling for three.
  var countValue = res.points ? 100 + (res.points - 1) * 55 : 0;
  if (res.team === team) value += countValue;
  else if (res.team === foe) value -= countValue;
  stones.forEach(function (s) {
    if (!s.active) return;
    var d = dist(s.x, s.y, TEE.x, TEE.y);
    var sign = s.team === team ? 1 : -1;
    value += sign * 2.5;                       // stones in play build an end
    if (d <= HOUSE_R + STONE_R) {
      value += sign * (26 * (1 - d / (HOUSE_R + STONE_R)) + 6);
    } else if (s.x > HOG_X && s.x < TEE.x - HOUSE_R + 10 && Math.abs(s.y - CENTER_Y) < 95) {
      value += sign * (9 + (res.team === s.team ? 9 : 0)); // guard, worth more when protecting shot stone
    }
  });
  return value;
}

/* Aim helper: angle/speed/spin to finish near (tx,ty). Curl bends the
   stone sideways, so we aim off by roughly the expected deflection.  */
function shotToTarget(team, tx, ty, spin, extraSpeed) {
  var d = dist(RELEASE.x, RELEASE.y, tx, ty);
  var speed = speedForDistance(d) * (extraSpeed || 1);
  var deflect = spin * clamp(d / 760, 0, 1) * 62;   // px of curl over the trip
  var aimY = ty - deflect;
  return { team: team, angle: Math.atan2(aimY - RELEASE.y, tx - RELEASE.x),
           speed: speed, spin: spin };
}

function aiChooseShot(stones, team, stonesLeftForTeam, difficulty, deliveredCount) {
  var foe = otherTeam(team);
  var candidates = [];
  function add(shot, kind) { if (shot) candidates.push({ shot: shot, kind: kind }); }

  var inHouse = houseStones(stones);
  var foeStones = stones.filter(function (s) { return s.active && s.team === foe; });
  var counting = scoreEnd(stones);
  var lastStone = stonesLeftForTeam <= 1;

  // Draws: button and a few spots around it.
  [[TEE.x, TEE.y], [TEE.x - 34, TEE.y - 30], [TEE.x - 34, TEE.y + 30],
   [TEE.x + 40, TEE.y - 26], [TEE.x + 40, TEE.y + 26], [TEE.x - 70, TEE.y]]
    .forEach(function (t) {
      add(shotToTarget(team, t[0], t[1], 0.75), "draw");
      add(shotToTarget(team, t[0], t[1], -0.75), "draw");
      add(shotToTarget(team, t[0], t[1], 0), "draw");
    });
  // Guards in front of the house (skip on the last stone: go for points).
  if (!lastStone) {
    [[HOG_X + 92, CENTER_Y], [HOG_X + 92, CENTER_Y - 52], [HOG_X + 92, CENTER_Y + 52],
     [TEE.x - HOUSE_R - 46, CENTER_Y]].forEach(function (t) {
      add(shotToTarget(team, t[0], t[1], 0.5), "guard");
      add(shotToTarget(team, t[0], t[1], -0.5), "guard");
    });
  }
  // Takeouts / raises on every opposing stone that matters, plus a
  // freeze (draw right up against their best stone).
  foeStones.forEach(function (s) {
    var dHouse = dist(s.x, s.y, TEE.x, TEE.y);
    if (dHouse > HOUSE_R + 90 && s.x < TEE.x - HOUSE_R - 60) return; // deep guard: leave it
    [1.12, 1.25, 1.42].forEach(function (mult) {
      var base = shotToTarget(team, s.x, s.y, 0, mult);
      add(base, "takeout");
      var curled = shotToTarget(team, s.x, s.y, s.y < CENTER_Y ? 0.8 : -0.8, mult);
      add(curled, "takeout");
    });
    if (dHouse <= HOUSE_R + STONE_R) {
      add(shotToTarget(team, s.x - STONE_R * 2 - 4, s.y, 0.6), "freeze");
      add(shotToTarget(team, s.x - STONE_R * 2 - 4, s.y, -0.6), "freeze");
    }
  });
  // If we are counting with stones to spare, bury another one / guard.
  if (counting.team === team && !lastStone && inHouse.length) {
    var best = inHouse[0].stone;
    add(shotToTarget(team, best.x - 120, best.y, 0.5), "guard");
    add(shotToTarget(team, best.x - 120, best.y, -0.5), "guard");
  }

  function judge(c) {
    var out = simulateShot(stones, c.shot, false, { deliveredCount: deliveredCount || 0 });
    var v = evaluatePosition(out.stones, team);
    // Style shaping so the AI plays recognisable curling: build the end
    // early with draws and guards, save the heavy takeouts for later.
    if (c.kind === "guard" && counting.team === team) v += 12;
    // Counting early with the free guard zone still in force? Put a
    // guard up and make the opponent come around it.
    var ownGuard = stones.some(function (s) {
      return s.active && s.team === team && s.x > HOG_X &&
             dist(s.x, s.y, TEE.x, TEE.y) > HOUSE_R + STONE_R;
    });
    if (c.kind === "guard" && counting.team === team &&
        stonesLeftForTeam >= 4 && (deliveredCount || 0) < 5 && !ownGuard) v += 72;
    if (c.kind === "takeout" && counting.team === foe) v += 4;
    if (c.kind === "draw" && !inHouse.length) v += 3;
    if (stonesLeftForTeam >= 6 && c.kind === "takeout") v -= 26;
    if (stonesLeftForTeam >= 6 && (c.kind === "guard" || c.kind === "draw")) v += 6;
    if (out.fgzViolation) v -= 30;
    if (out.delivered.active === false) v -= 10;     // wasted stone
    return v;
  }

  var best = null, bestVal = -Infinity;
  candidates.forEach(function (c) {
    var v = judge(c);
    if (v > bestVal) { bestVal = v; best = c; }
  });

  // Refine around the winner: nudge angle and speed.
  if (best) {
    var base = best.shot;
    [-0.006, -0.003, 0.003, 0.006].forEach(function (da) {
      [0.985, 1.015].forEach(function (ms) {
        var c = { kind: best.kind, shot: { team: team, angle: base.angle + da,
                  speed: base.speed * ms, spin: base.spin } };
        var v = judge(c);
        if (v > bestVal) { bestVal = v; best = c; }
      });
    });
  }

  // Execution error by difficulty.
  var diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
  var shot = { team: team,
               angle: best.shot.angle + gauss() * diff.angleSigma,
               speed: best.shot.speed * (1 + gauss() * diff.speedSigma),
               spin: best.shot.spin };
  return { shot: shot, kind: best.kind };
}

/* Export the pure core for Node-based tests; harmless in the browser. */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    simulateShot: simulateShot, scoreEnd: scoreEnd, aiChooseShot: aiChooseShot,
    shotToTarget: shotToTarget, powerToSpeed: powerToSpeed, speedToPower: speedToPower,
    makeStone: makeStone, evaluatePosition: evaluatePosition,
    applyFreeGuardRule: applyFreeGuardRule,
    TEE: TEE, RELEASE: RELEASE, HOUSE_R: HOUSE_R, HOG_X: HOG_X
  };
}

/* ---------------- 5. Procedural audio ----------------
   Every sound is synthesised with WebAudio: stone rumble, the clack of
   granite, broom swishes and little UI chimes. No audio files.       */

var AudioFX = {
  ctx: null, master: null, muted: false,
  slideGain: null, slideFilter: null, sweepGain: null,
  init: function () {
    if (this.ctx || typeof window === "undefined") return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    // Looping noise bed for the sliding stone + sweeping.
    var len = this.ctx.sampleRate * 2;
    var buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    var data = buffer.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {           // pinkish noise
      var white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }
    function loop(filterType, freq, q) {
      var src = AudioFX.ctx.createBufferSource();
      src.buffer = buffer; src.loop = true;
      var filter = AudioFX.ctx.createBiquadFilter();
      filter.type = filterType; filter.frequency.value = freq; filter.Q.value = q;
      var gain = AudioFX.ctx.createGain(); gain.gain.value = 0;
      src.connect(filter); filter.connect(gain); gain.connect(AudioFX.master);
      src.start();
      return { gain: gain, filter: filter };
    }
    var slide = loop("bandpass", 420, 0.7);
    this.slideGain = slide.gain; this.slideFilter = slide.filter;
    var sweep = loop("highpass", 2400, 0.6);
    this.sweepGain = sweep.gain;
  },
  resume: function () { if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); },
  setMuted: function (m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  },
  setSlide: function (speed, sweepIntensity) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    var g = speed > 6 ? clamp(speed / 620, 0, 1) * 0.34 : 0;
    this.slideGain.gain.setTargetAtTime(g, t, 0.08);
    this.slideFilter.frequency.setTargetAtTime(300 + speed * 0.9, t, 0.1);
    this.sweepGain.gain.setTargetAtTime(clamp(sweepIntensity, 0, 1) * 0.16, t, 0.05);
  },
  tone: function (freq, dur, type, vol, when) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime + (when || 0);
    var osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type || "sine"; osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  },
  click: function () { this.tone(660, 0.07, "triangle", 0.08); },
  release: function () { this.tone(220, 0.16, "sine", 0.1); this.tone(330, 0.2, "sine", 0.06, 0.05); },
  clack: function (strength) {
    if (!this.ctx) return;
    var v = clamp(strength / 320, 0.08, 0.65);
    this.tone(1900 + Math.random() * 500, 0.09, "triangle", v * 0.5);
    this.tone(840, 0.13, "sine", v * 0.7);
    this.tone(150, 0.1, "sine", v * 0.5);
  },
  thud: function () { this.tone(96, 0.22, "sine", 0.22); },
  chime: function (good) {
    if (good) { this.tone(659, 0.22, "sine", 0.14); this.tone(880, 0.34, "sine", 0.14, 0.13); }
    else { this.tone(392, 0.22, "sine", 0.12); this.tone(311, 0.36, "sine", 0.12, 0.14); }
  }
};

/* ---------------- 6. Rendering ---------------- */

function buildIceTexture() {
  var c = document.createElement("canvas");
  c.width = W; c.height = H;
  var x = c.getContext("2d");
  var rand = seededRand(20261230);
  var i, px, py;

  // Arena darkness + crowd speckle top and bottom.
  var bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#081426"); bg.addColorStop(0.5, "#0d2138"); bg.addColorStop(1, "#071120");
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  for (i = 0; i < 2600; i++) {
    px = rand() * W;
    py = rand() < 0.5 ? rand() * 40 : H - rand() * 40;
    var hues = ["#33507a", "#48688f", "#6b87a8", "#8fa9c4", "#54486e", "#71586a"];
    x.fillStyle = hues[(rand() * hues.length) | 0];
    x.globalAlpha = 0.25 + rand() * 0.55;
    x.beginPath(); x.arc(px, py, 1.6 + rand() * 2.4, 0, 7); x.fill();
  }
  x.globalAlpha = 1;

  // Boards with playful rink-side signage.
  function boards(y) {
    var g = x.createLinearGradient(0, y, 0, y + 32);
    g.addColorStop(0, "#123a63"); g.addColorStop(1, "#0c2a4a");
    x.fillStyle = g; x.fillRect(0, y, W, 32);
    x.fillStyle = "rgba(255,255,255,0.16)"; x.fillRect(0, y, W, 2);
    x.font = "800 15px 'Avenir Next','Segoe UI',system-ui,sans-serif";
    x.textBaseline = "middle";
    var words = ["HOUSE PARTY CURLING", "SWEEP!", "DRAW WEIGHT", "HURRY HARD",
                 "BUTTON OR BUST", "GUARD THE HOUSE"];
    var wx = 26;
    for (var k = 0; k < words.length; k++) {
      x.fillStyle = k % 2 ? "rgba(245,185,33,0.92)" : "rgba(238,244,251,0.92)";
      x.fillText(words[k], wx, y + 17);
      wx += x.measureText(words[k]).width + 54;
      x.fillStyle = "rgba(87,182,255,0.8)";
      x.beginPath(); x.arc(wx - 27, y + 16, 3.4, 0, 7); x.fill();
    }
  }
  boards(42); boards(H - 74);

  // The sheet.
  var sheetGrad = x.createLinearGradient(SHEET.x, SHEET.y, SHEET.x, SHEET.y + SHEET.h);
  sheetGrad.addColorStop(0, "#dfeef8");
  sheetGrad.addColorStop(0.5, "#f2f9fd");
  sheetGrad.addColorStop(1, "#d9eaf6");
  x.save();
  roundRect(x, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 14);
  x.fillStyle = sheetGrad; x.fill();
  x.clip();

  // Pebble texture + skate scratches.
  for (i = 0; i < 5200; i++) {
    px = SHEET.x + rand() * SHEET.w; py = SHEET.y + rand() * SHEET.h;
    x.fillStyle = rand() < 0.5 ? "rgba(120,160,195,0.13)" : "rgba(255,255,255,0.5)";
    x.fillRect(px, py, 1.6, 1.6);
  }
  x.lineWidth = 1;
  for (i = 0; i < 130; i++) {
    px = SHEET.x + rand() * SHEET.w; py = SHEET.y + rand() * SHEET.h;
    var len = 24 + rand() * 130, ang = (rand() - 0.5) * 0.35;
    x.strokeStyle = "rgba(140,175,205," + (0.05 + rand() * 0.1) + ")";
    x.beginPath(); x.moveTo(px, py);
    x.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len); x.stroke();
  }
  // Soft sheen down the middle.
  var sheen = x.createRadialGradient(560, CENTER_Y, 60, 560, CENTER_Y, 620);
  sheen.addColorStop(0, "rgba(255,255,255,0.35)"); sheen.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = sheen; x.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);

  // Painted lines.
  function vline(lx, color, width, dash) {
    x.strokeStyle = color; x.lineWidth = width;
    x.setLineDash(dash || []);
    x.beginPath(); x.moveTo(lx, SHEET.y + 4); x.lineTo(lx, SHEET.y + SHEET.h - 4); x.stroke();
    x.setLineDash([]);
  }
  x.strokeStyle = "rgba(43,108,184,0.4)"; x.lineWidth = 2;      // centre line
  x.setLineDash([10, 9]);
  x.beginPath(); x.moveTo(SHEET.x + 6, CENTER_Y); x.lineTo(SHEET.x + SHEET.w - 6, CENTER_Y); x.stroke();
  x.setLineDash([]);
  vline(HOG_X, "rgba(214,58,42,0.85)", 7);                      // hog line
  vline(TEE.x, "rgba(43,108,184,0.55)", 3);                     // tee line
  vline(BACK_X, "rgba(43,108,184,0.55)", 3);                    // back line
  vline(SHEET.x + 58, "rgba(43,108,184,0.35)", 3);              // near hog (decor)
  x.strokeStyle = "rgba(43,108,184,0.65)"; x.lineWidth = 3;     // side lines
  x.beginPath();
  x.moveTo(SHEET.x + 4, SIDE_TOP); x.lineTo(SHEET.x + SHEET.w - 4, SIDE_TOP);
  x.moveTo(SHEET.x + 4, SIDE_BOT); x.lineTo(SHEET.x + SHEET.w - 4, SIDE_BOT);
  x.stroke();

  // House rings (painted under the ice: slightly translucent).
  for (i = 0; i < RINGS.length; i++) {
    x.globalAlpha = 0.88;
    x.fillStyle = RINGS[i].c;
    x.beginPath(); x.arc(TEE.x, TEE.y, RINGS[i].r, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
  x.strokeStyle = "rgba(20,50,85,0.35)"; x.lineWidth = 2;
  x.beginPath(); x.arc(TEE.x, TEE.y, HOUSE_R, 0, 7); x.stroke();
  // Button cross.
  x.strokeStyle = "rgba(214,58,42,0.9)"; x.lineWidth = 3;
  x.beginPath();
  x.moveTo(TEE.x - 9, TEE.y); x.lineTo(TEE.x + 9, TEE.y);
  x.moveTo(TEE.x, TEE.y - 9); x.lineTo(TEE.x, TEE.y + 9);
  x.stroke();

  // Faint near house behind the hack (you deliver from this end).
  x.globalAlpha = 0.1;
  for (i = 0; i < RINGS.length; i++) {
    x.fillStyle = RINGS[i].c;
    x.beginPath(); x.arc(RELEASE.x, CENTER_Y, RINGS[i].r, 0, 7); x.fill();
  }
  x.globalAlpha = 1;

  // Hack (delivery foothold) + release marker.
  x.fillStyle = "#33506e";
  roundRect(x, RELEASE.x - 42, CENTER_Y - 26, 12, 52, 5); x.fill();
  x.fillStyle = "rgba(51,80,110,0.5)";
  roundRect(x, RELEASE.x - 42, CENTER_Y - 26, 12, 10, 5); x.fill();
  x.strokeStyle = "rgba(51,80,110,0.35)"; x.lineWidth = 2;
  x.setLineDash([5, 6]);
  x.beginPath(); x.arc(RELEASE.x, RELEASE.y, STONE_R + 7, 0, 7); x.stroke();
  x.setLineDash([]);

  // Line labels.
  x.font = "700 11px 'Avenir Next','Segoe UI',system-ui,sans-serif";
  x.fillStyle = "rgba(160,40,26,0.75)";
  x.fillText("HOG LINE", HOG_X - 30, SHEET.y + 20);
  x.fillStyle = "rgba(30,80,140,0.7)";
  x.fillText("BACK LINE", BACK_X - 34, SHEET.y + 20);
  x.fillText("THE HOUSE", TEE.x - 34, SHEET.y + SHEET.h - 14);
  x.restore();

  // Sheet edge + soft shadow onto the boards.
  x.strokeStyle = "rgba(10,30,55,0.55)"; x.lineWidth = 2;
  roundRect(x, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 14); x.stroke();
  return c;
}
function roundRect(x, px, py, w, h, r) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

function drawStone(x, s, alpha, pulse) {
  var team = TEAMS[s.team];
  x.save();
  x.globalAlpha = alpha == null ? 1 : alpha;
  // Shadow.
  x.fillStyle = "rgba(18,42,70,0.3)";
  x.beginPath();
  x.ellipse(s.x + 3, s.y + 6, STONE_R * 1.02, STONE_R * 0.82, 0, 0, 7);
  x.fill();
  if (pulse) {
    x.strokeStyle = "rgba(255,205,60," + (0.55 + 0.4 * Math.sin(pulse)) + ")";
    x.lineWidth = 3.5;
    x.beginPath(); x.arc(s.x, s.y, STONE_R + 6 + Math.sin(pulse) * 2, 0, 7); x.stroke();
  }
  // Granite body.
  var g = x.createRadialGradient(s.x - 6, s.y - 7, 3, s.x, s.y, STONE_R + 2);
  g.addColorStop(0, "#f6f9fb"); g.addColorStop(0.45, "#c3ccd4");
  g.addColorStop(0.8, "#8b96a1"); g.addColorStop(1, "#5f6a75");
  x.fillStyle = g;
  x.beginPath(); x.arc(s.x, s.y, STONE_R, 0, 7); x.fill();
  // Speckles (stable per stone).
  var rand = seededRand(1000 + (s.id || 1) * 7919);
  for (var i = 0; i < 26; i++) {
    var a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * (STONE_R - 3.5);
    x.fillStyle = rand() < 0.55 ? "rgba(70,82,95,0.5)" : "rgba(255,255,255,0.55)";
    x.beginPath();
    x.arc(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr, 0.9 + rand() * 1.3, 0, 7);
    x.fill();
  }
  // Running band + top dish.
  x.strokeStyle = "rgba(52,64,78,0.55)"; x.lineWidth = 2.4;
  x.beginPath(); x.arc(s.x, s.y, STONE_R - 1.4, 0, 7); x.stroke();
  var dish = x.createRadialGradient(s.x - 3, s.y - 4, 2, s.x, s.y, STONE_R * 0.66);
  dish.addColorStop(0, "#eef3f7"); dish.addColorStop(1, "#a7b2bd");
  x.fillStyle = dish;
  x.beginPath(); x.arc(s.x, s.y, STONE_R * 0.66, 0, 7); x.fill();
  x.strokeStyle = "rgba(52,64,78,0.35)"; x.lineWidth = 1.4;
  x.beginPath(); x.arc(s.x, s.y, STONE_R * 0.66, 0, 7); x.stroke();
  // Handle, rotated by the stone's spin angle.
  x.translate(s.x, s.y); x.rotate(s.angle || 0);
  x.fillStyle = "rgba(20,35,55,0.3)";
  roundRect(x, -13, -3.4, 26, 9.5, 4.5); x.fill();
  var hg = x.createLinearGradient(0, -6, 0, 5);
  hg.addColorStop(0, team.handleLight); hg.addColorStop(0.55, team.handle); hg.addColorStop(1, team.handleDark);
  x.fillStyle = hg;
  roundRect(x, -13, -5.4, 26, 9.5, 4.5); x.fill();
  x.fillStyle = "rgba(255,255,255,0.35)";
  roundRect(x, -11, -4.6, 22, 3, 1.5); x.fill();
  x.fillStyle = "#3c4754";
  x.beginPath(); x.arc(0, -0.6, 3.1, 0, 7); x.fill();
  x.fillStyle = "rgba(255,255,255,0.5)";
  x.beginPath(); x.arc(-1, -1.6, 1.1, 0, 7); x.fill();
  x.restore();
}

/* ---------------- 7. Game flow, input & UI ---------------- */

if (typeof document !== "undefined") {
(function () {
  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  var ice = buildIceTexture();
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    toast: $("toast"), turnBanner: $("turn-banner"), turnSub: $("turn-sub"),
    stonesYou: $("stones-you"), stonesAi: $("stones-ai"), hammer: $("hammer-line"),
    scoreboard: $("scoreboard"), counting: $("counting-line"), log: $("log"),
    curlSlider: $("curl-slider"), curlValue: $("curl-value"),
    powerFill: $("power-fill"), powerValue: $("power-value"),
    sweepFill: $("sweep-fill"), sweepValue: $("sweep-value"), hint: $("shot-hint"),
    overlayTitle: $("overlay-title"), overlaySummary: $("overlay-summary"),
    overlayHelp: $("overlay-help"), overlayPause: $("overlay-pause"),
    summaryKicker: $("summary-kicker"), summaryTitle: $("summary-title"),
    summaryBody: $("summary-body"), summaryScore: $("summary-score"),
    btnNext: $("btn-next"), btnSound: $("btn-sound"), btnSpeed: $("btn-speed")
  };

  var G = {
    screen: "title",            // title | playing | summary
    phase: "idle",              // aim | charging | moving | aiThink | aiAim | idle
    stones: [], ghosts: [], trail: [],
    end: 1, totalEnds: 4, difficulty: "normal",
    scores: { you: [], ai: [] }, hammer: "you", turn: "you",
    thrown: { you: 0, ai: 0 }, deliveredCount: 0, nextId: 1,
    aimAngle: 0, curl: 0, power: 0,
    mouse: { x: TEE.x, y: CENTER_Y, down: false },
    scrubEnergy: 0, sweepHold: false, sweepIntensity: 0,
    delivered: null, preShot: null, shotKind: null, shotHits: 0,
    aiShot: null, aiKind: null, aiTimer: 0, aiTargetX: TEE.x,
    settleTimer: 0, paused: false, helpOpen: false, speedMult: 1,
    countingIds: [], matchOver: false, previewCache: null, keys: {},
    demoStones: []
  };
  // A little arrangement behind the title panel so the first screen
  // already looks like a curling end in progress.
  (function () {
    var spots = [
      ["you", TEE.x - 18, TEE.y + 12], ["ai", TEE.x + 42, TEE.y - 34],
      ["you", TEE.x - 84, TEE.y - 52], ["ai", TEE.x + 6, TEE.y + 74],
      ["you", HOG_X + 96, CENTER_Y - 18], ["ai", TEE.x - 128, TEE.y + 40]
    ];
    spots.forEach(function (sp, i) {
      var s = makeStone(sp[0], sp[1], sp[2], 500 + i);
      s.angle = i * 1.13;
      G.demoStones.push(s);
    });
    var ready = makeStone("you", RELEASE.x, RELEASE.y, 499);
    ready.angle = -0.4;
    G.demoStones.push(ready);
  })();

  /* ---------- small UI helpers ---------- */
  var toastTimer = null;
  function toast(text, ms) {
    els.toast.textContent = text;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove("show"); }, ms || 2100);
  }
  function log(text) {
    var li = document.createElement("li");
    var when = document.createElement("span");
    when.className = "when";
    when.textContent = "End " + G.end;
    li.appendChild(when);
    li.appendChild(document.createTextNode(text));
    els.log.insertBefore(li, els.log.firstChild);
    while (els.log.children.length > 6) els.log.removeChild(els.log.lastChild);
  }
  function totals() {
    function sum(a) { return a.reduce(function (x, y) { return x + (y || 0); }, 0); }
    return { you: sum(G.scores.you), ai: sum(G.scores.ai) };
  }
  function renderScoreboard() {
    var ends = Math.max(G.totalEnds, G.scores.you.length, G.end);
    var html = "<tr><th class='team'></th>";
    for (var e = 1; e <= ends; e++) html += "<th>" + e + "</th>";
    html += "<th>Total</th></tr>";
    ["you", "ai"].forEach(function (team) {
      html += "<tr><td class='team'><span class='dot dot-" +
        (team === "you" ? "red" : "yellow") + "'></span> " + TEAMS[team].name + "</td>";
      for (var e = 1; e <= ends; e++) {
        var v = G.scores[team][e - 1];
        var cls = (e === G.end && G.screen === "playing") ? " class='current'" : "";
        html += "<td" + cls + ">" + (v == null ? "<span class='dim'>·</span>" : v) + "</td>";
      }
      html += "<td class='total'>" + totals()[team] + "</td></tr>";
    });
    els.scoreboard.innerHTML = html;
  }
  function renderPips() {
    function fill(el, team, cls) {
      el.className = "pips " + cls;
      el.innerHTML = "";
      for (var i = 0; i < STONES_PER_END; i++) {
        var pip = document.createElement("span");
        pip.className = "pip" + (i < G.thrown[team] ? " spent" : "");
        el.appendChild(pip);
      }
    }
    fill(els.stonesYou, "you", "");
    fill(els.stonesAi, "ai", "pips-ai");
  }
  function renderCounting() {
    if (G.screen === "title") { els.counting.textContent = "No stones in the house yet."; return; }
    var res = scoreEnd(G.stones);
    if (!res.team) {
      els.counting.innerHTML = houseStones(G.stones).length
        ? "House is contested, nobody counting."
        : "House is empty — first one in sets the pace.";
    } else {
      els.counting.innerHTML = "<strong>" + (res.team === "you" ? "You are" : "AI is") +
        " counting " + res.points + "</strong> right now.";
    }
  }
  function renderTurn() {
    var banner, sub;
    if (G.screen === "title") {
      banner = "Welcome to the rink";
      sub = "Pick a difficulty and step onto the ice.";
    } else if (G.screen === "summary") {
      banner = G.matchOver ? "Match complete" : "End " + G.end + " complete";
      sub = "Take a breath. The ice crew is sweeping.";
    } else if (G.phase === "aim" || G.phase === "charging") {
      banner = "<span class='red'>Your stone</span> — stone " + (G.thrown.you + 1) + " of 8";
      sub = G.thrown.you === 7 && G.hammer === "you"
        ? "Last stone of the end. Make it count."
        : "Aim, set your curl, hold to charge.";
    } else if (G.phase === "moving") {
      banner = G.delivered && G.delivered.team === "you"
        ? "<span class='red'>Your stone</span> is sliding…"
        : "<span class='yellow'>AI stone</span> is sliding…";
      sub = G.delivered && G.delivered.team === "you"
        ? "Scrub the mouse or hold Space to sweep!"
        : "Watch the line it takes.";
    } else {
      banner = "<span class='yellow'>AI</span> to throw — stone " + (G.thrown.ai + 1) + " of 8";
      sub = G.phase === "aiAim" ? "The AI has picked its shot…" : "The AI skip is reading the ice…";
    }
    els.turnBanner.innerHTML = banner;
    els.turnSub.textContent = sub;
    els.hammer.innerHTML = G.screen === "title" ? "" :
      "Hammer (last stone): <strong>" + (G.hammer === "you" ? "You" : "AI") + "</strong>" +
      " · End " + G.end + " of " + G.totalEnds +
      (G.end > G.totalEnds ? " (extra end)" : "") +
      " · " + DIFFICULTY[G.difficulty].label + " AI";
    els.hint.textContent =
      G.phase === "aim" ? "Move the mouse to aim. The dotted line is the path at draw weight — hold to charge for more." :
      G.phase === "charging" ? "Release to throw! Hog ≈ 25 · Draw ≈ 41 · Takeout ≈ 78." :
      G.phase === "moving" && G.delivered && G.delivered.team === "you"
        ? "SWEEP! Scrub the mouse side to side (or hold Space) to carry it farther and straighten the curl." :
      G.phase === "moving" ? "Stone away. Sweeping only helps your own stones." :
      "First five stones: opponent guards can't be removed (free guard zone).";
    renderPips(); renderCounting(); renderScoreboard();
  }

  /* ---------- match / end flow ---------- */
  function newMatch() {
    G.scores = { you: [], ai: [] };
    G.end = 1; G.hammer = "you"; G.matchOver = false;
    els.log.innerHTML = "";
    log("Match started — " + G.totalEnds + " ends, " + DIFFICULTY[G.difficulty].label + " AI. You have the hammer.");
    startEnd();
  }
  function startEnd() {
    G.stones = []; G.ghosts = []; G.trail = [];
    G.thrown = { you: 0, ai: 0 }; G.deliveredCount = 0;
    G.countingIds = []; G.delivered = null; G.screen = "playing";
    G.turn = otherTeam(G.hammer);
    els.overlayTitle.classList.add("hidden");
    els.overlaySummary.classList.add("hidden");
    log("End " + G.end + " — " + (G.turn === "you" ? "you throw" : "AI throws") + " first.");
    beginTurn();
  }
  function beginTurn() {
    G.previewCache = null;
    G.power = 0; G.sweepIntensity = 0; G.scrubEnergy = 0;
    updatePowerUI(0);
    if (G.turn === "you") {
      G.phase = "aim";
      G.aimAngle = Math.atan2(G.mouse.y - RELEASE.y, Math.max(G.mouse.x, RELEASE.x + 60) - RELEASE.x);
      G.aimAngle = clamp(G.aimAngle, -0.24, 0.24);
    } else {
      G.phase = "aiThink";
      G.aiTimer = 0.85;
    }
    renderTurn();
  }
  function throwStone(team, angle, speed, spin, kind) {
    G.preShot = cloneStones(G.stones);
    var s = makeStone(team, RELEASE.x, RELEASE.y, G.nextId++);
    s.vx = Math.cos(angle) * speed;
    s.vy = Math.sin(angle) * speed;
    s.spin = spin;
    s.delivered = true;
    s.angle = angle + (spin >= 0 ? -0.5 : 0.5);
    G.stones.push(s);
    G.delivered = s;
    G.shotKind = kind || null;
    G.shotHits = 0;
    G.trail = [];
    G.thrown[team]++;
    G.phase = "moving";
    G.settleTimer = 0;
    AudioFX.release();
    renderTurn();
  }
  function onSettled() {
    var delivered = G.delivered;
    var before = G.preShot || [];
    var hogRemoved = applyHogRule(G.stones);
    var fgz = applyFreeGuardRule(G.stones, before, delivered,
                                 delivered.team, G.deliveredCount);
    G.deliveredCount++;
    // Fade-out ghosts for anything removed this shot.
    G.stones.forEach(function (s) {
      if (!s.active && !s.ghosted) {
        s.ghosted = true;
        G.ghosts.push({ x: s.x, y: s.y, team: s.team, angle: s.angle, id: s.id, alpha: 0.85 });
      }
    });
    G.stones = G.stones.filter(function (s) { return s.active; });
    G.stones.forEach(function (s) { s.delivered = false; });
    AudioFX.setSlide(0, 0);
    els.sweepFill.style.width = "0%"; els.sweepValue.textContent = "";

    commentOnShot(delivered, before, hogRemoved, fgz);
    G.delivered = null; G.preShot = null;

    if (G.thrown.you >= STONES_PER_END && G.thrown.ai >= STONES_PER_END) {
      finishEnd();
    } else {
      G.turn = otherTeam(G.turn);
      beginTurn();
    }
  }
  function commentOnShot(delivered, before, hogRemoved, fgz) {
    var team = delivered.team, foe = otherTeam(team);
    var who = team === "you" ? "You" : "AI";
    var foeBefore = before.filter(function (s) { return s.active && s.team === foe; }).length;
    var foeNow = G.stones.filter(function (s) { return s.team === foe; }).length;
    var removedFoe = Math.max(0, foeBefore - foeNow);
    var dHouse = dist(delivered.x, delivered.y, TEE.x, TEE.y);
    var res = scoreEnd(G.stones);
    var line = null, big = null;

    if (fgz) {
      big = "Free guard zone!";
      line = who + " removed a protected guard — it's replaced and the thrown stone comes off.";
      AudioFX.thud();
    } else if (!delivered.active && delivered.outReason === "hog") {
      big = "Hogged it!";
      line = (team === "you" ? "Your" : "The AI") + " stone didn't cross the hog line and is removed.";
      AudioFX.thud();
    } else if (!delivered.active && removedFoe > 0) {
      big = "Hit and roll out";
      line = who + " took out " + removedFoe + " and rolled away. The house breathes again.";
    } else if (!delivered.active) {
      big = "Through the house";
      line = who + " had too much weight — stone removed.";
      AudioFX.thud();
    } else if (removedFoe >= 2) {
      big = "Double takeout!";
      line = who + " cleared " + removedFoe + " stones in one shot. The crowd loves it.";
    } else if (removedFoe === 1 && G.shotHits > 0) {
      big = "Takeout!";
      line = who + " removed a " + (foe === "you" ? "red" : "yellow") + " stone" +
             (dHouse <= HOUSE_R + STONE_R ? " and stayed in the house." : ".");
    } else if (dHouse < 26) {
      big = "Right on the button!";
      line = who + " parked it on the button. That's the shot of the end so far.";
    } else if (dHouse <= HOUSE_R + STONE_R) {
      line = who + " drew into the house" +
             (res.team === team ? " and " + (team === "you" ? "you are" : "AI is") +
               " counting " + res.points + "." : ".");
    } else if (delivered.x > HOG_X && delivered.x < TEE.x - HOUSE_R) {
      line = who + " put up a guard in front of the house.";
    } else {
      line = who + " threw stone " + G.thrown[team] + " of 8.";
    }
    if (big) toast(big);
    if (line) log(line);
    renderCounting();
  }
  function finishEnd() {
    var res = scoreEnd(G.stones);
    G.scores.you[G.end - 1] = res.team === "you" ? res.points : 0;
    G.scores.ai[G.end - 1] = res.team === "ai" ? res.points : 0;
    G.countingIds = res.counting.map(function (s) { return s.id; });
    if (res.team) G.hammer = otherTeam(res.team);   // blank end: hammer stays
    G.screen = "summary"; G.phase = "idle";
    var t = totals();
    var lastEnd = G.end >= G.totalEnds;
    G.matchOver = lastEnd && t.you !== t.ai;

    if (G.matchOver) {
      var won = t.you > t.ai;
      els.summaryKicker.textContent = "Final score";
      els.summaryTitle.textContent = won ? "You win the match!" : "AI takes the match";
      els.summaryBody.textContent = won
        ? "The house party is yours. Somewhere, a skip is nodding approvingly."
        : "The AI read the ice a touch better today. Run it back?";
      els.btnNext.textContent = "Play again";
      AudioFX.chime(won);
      toast(won ? "You win " + t.you + "–" + t.ai : "AI wins " + t.ai + "–" + t.you, 3200);
    } else if (lastEnd && t.you === t.ai) {
      els.summaryKicker.textContent = "All square";
      els.summaryTitle.textContent = "Tied " + t.you + "–" + t.ai + "!";
      els.summaryBody.textContent = "Extra end: first side to score wins the match. " +
        (G.hammer === "you" ? "You have the hammer." : "The AI has the hammer.");
      els.btnNext.textContent = "Play the extra end";
      AudioFX.chime(true);
    } else {
      els.summaryKicker.textContent = "End " + G.end + " of " + G.totalEnds + " complete";
      els.summaryTitle.textContent = !res.team ? "Blank end"
        : res.team === "you" ? "You score " + res.points : "AI scores " + res.points;
      els.summaryBody.textContent = !res.team
        ? "Nobody counted, so the hammer stays with " + (G.hammer === "you" ? "you." : "the AI.")
        : (res.team === "you"
            ? "Nice end. The AI gets the hammer next."
            : "The AI banks " + res.points + ". You get the hammer next — use it.");
      els.btnNext.textContent = "Next end";
      AudioFX.chime(res.team === "you");
      if (res.team) toast((res.team === "you" ? "You score " : "AI scores ") + res.points + "!");
    }
    els.summaryScore.textContent = "You " + t.you + "  ·  " + t.ai + " AI";
    log("End " + G.end + ": " + (!res.team ? "blank" :
        (res.team === "you" ? "you score " : "AI scores ") + res.points) +
        ". Match: you " + t.you + "–" + t.ai + " AI.");
    els.overlaySummary.classList.remove("hidden");
    renderTurn();
  }

  /* ---------- per-frame update ---------- */
  function update(dt) {
    // Ghosts fade regardless of phase.
    G.ghosts.forEach(function (g) { g.alpha -= dt * 0.55; });
    G.ghosts = G.ghosts.filter(function (g) { return g.alpha > 0; });
    if (G.paused || G.helpOpen) return;

    // Keyboard fine-aim.
    if (G.phase === "aim" || G.phase === "charging") {
      var adj = 0;
      if (G.keys.ArrowUp || G.keys.ArrowLeft) adj -= 1;
      if (G.keys.ArrowDown || G.keys.ArrowRight) adj += 1;
      if (adj) { G.aimAngle = clamp(G.aimAngle + adj * dt * 0.14, -0.24, 0.24); G.previewCache = null; }
    }
    if (G.phase === "charging") {
      G.power = clamp(G.power + dt * 62, 0, 100);
      G.previewCache = null;
      updatePowerUI(G.power);
    }
    if (G.phase === "aiThink") {
      G.aiTimer -= dt * G.speedMult;
      if (G.aiTimer <= 0) {
        var pick = aiChooseShot(G.stones, "ai", STONES_PER_END - G.thrown.ai,
                                G.difficulty, G.deliveredCount);
        G.aiShot = pick.shot; G.aiKind = pick.kind;
        var preview = simulateShot(G.stones, pick.shot, false,
                                   { deliveredCount: G.deliveredCount });
        G.aiTargetX = preview.delivered.x;
        G.phase = "aiAim"; G.aiTimer = 0.85;
        G.previewCache = null;
        renderTurn();
      }
    } else if (G.phase === "aiAim") {
      G.aiTimer -= dt * G.speedMult;
      if (G.aiTimer <= 0) {
        throwStone("ai", G.aiShot.angle, G.aiShot.speed, G.aiShot.spin, G.aiKind);
      }
    } else if (G.phase === "moving") {
      stepMoving(dt);
    }
  }
  function stepMoving(dt) {
    var delivered = G.delivered;
    // Sweep intensity.
    G.scrubEnergy = Math.max(0, G.scrubEnergy - dt * 2.4);
    var intensity = 0;
    if (delivered && delivered.team === "you") {
      intensity = clamp(G.scrubEnergy + (G.sweepHold ? 0.85 : 0), 0, 1);
    } else if (delivered && delivered.team === "ai" && delivered.active) {
      var sp = speedOf(delivered);
      var stopX = delivered.x + (delivered.vx * Math.abs(delivered.vx)) / (2 * FRICTION);
      if (sp > 30 && sp < 210 && delivered.x < TEE.x && stopX < G.aiTargetX - 26) intensity = 0.8;
    }
    G.sweepIntensity = intensity;
    els.sweepFill.style.width = (intensity * 100).toFixed(0) + "%";
    els.sweepValue.textContent = intensity > 0.55 ? "HURRY HARD!" :
      intensity > 0.15 ? "Sweeping…" : "";

    var simDt = dt * G.speedMult;
    var steps = Math.max(1, Math.round(simDt / (1 / 120)));
    var h = simDt / steps;
    for (var i = 0; i < steps; i++) {
      var events = stepPhysics(G.stones, h,
        delivered ? { team: delivered.team, intensity: intensity } : null);
      events.forEach(function (ev) {
        if (ev.type === "hit") {
          G.shotHits++;
          AudioFX.clack(ev.strength);
        } else if (ev.type === "out" && !ev.stone.ghosted) {
          ev.stone.ghosted = true;
          G.ghosts.push({ x: ev.stone.x, y: ev.stone.y, team: ev.stone.team,
                          angle: ev.stone.angle, id: ev.stone.id, alpha: 0.85 });
          AudioFX.thud();
        }
      });
    }
    if (delivered && delivered.active) {
      G.trail.push({ x: delivered.x, y: delivered.y });
      if (G.trail.length > 90) G.trail.shift();
      AudioFX.setSlide(speedOf(delivered), intensity);
    } else {
      AudioFX.setSlide(0, 0);
    }
    if (!anyMoving(G.stones)) {
      G.settleTimer += dt;
      if (G.settleTimer > 0.4) onSettled();
    } else {
      G.settleTimer = 0;
    }
  }
  function updatePowerUI(p) {
    els.powerFill.style.width = p.toFixed(0) + "%";
    els.powerValue.textContent = p > 0 ? Math.round(p) + "" : "—";
  }

  /* ---------- drawing the scene ---------- */
  function drawPreview(shot, color) {
    var key = [shot.angle.toFixed(4), shot.speed.toFixed(1), shot.spin.toFixed(2),
               G.stones.length, G.deliveredCount].join("|");
    if (!G.previewCache || G.previewCache.key !== key) {
      G.previewCache = { key: key,
        sim: simulateShot(G.stones, shot, true, { deliveredCount: G.deliveredCount }) };
    }
    var sim = G.previewCache.sim;
    var path = sim.path || [];
    var upto = Math.max(2, Math.floor(path.length * 0.68));
    for (var i = 1; i < upto; i++) {
      var frac = i / upto;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.85 * (1 - frac * 0.75);
      ctx.beginPath();
      ctx.arc(path[i].x, path[i].y, 3.4 - frac * 1.6, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (sim.firstHit) {
      var fh = sim.firstHit;
      ctx.strokeStyle = "rgba(214,58,42,0.85)"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(fh.target.x, fh.target.y, STONE_R + 5, 0, 7); ctx.stroke();
      ctx.fillStyle = "rgba(214,58,42,0.9)";
      ctx.beginPath(); ctx.arc(fh.x, fh.y, 4, 0, 7); ctx.fill();
    }
    return sim;
  }
  function draw(now) {
    ctx.drawImage(ice, 0, 0);
    var stones = G.screen === "title" ? G.demoStones : G.stones;

    // Trail behind the sliding stone.
    if (G.phase === "moving" && G.trail.length > 2) {
      ctx.strokeStyle = "rgba(90,140,190,0.35)";
      ctx.lineWidth = STONE_R * 1.15; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(G.trail[0].x, G.trail[0].y);
      for (var i = 1; i < G.trail.length; i++) ctx.lineTo(G.trail[i].x, G.trail[i].y);
      ctx.stroke();
    }

    // Aim / AI preview.
    if (G.screen === "playing" && (G.phase === "aim" || G.phase === "charging")) {
      var speed = G.phase === "charging" ? powerToSpeed(G.power) : powerToSpeed(41);
      drawPreview({ team: "you", angle: G.aimAngle, speed: speed, spin: G.curl },
                  "rgba(28,92,160,1)");
      // Ready stone + aim arrow.
      var ready = { x: RELEASE.x, y: RELEASE.y, team: "you", angle: G.aimAngle - 0.5, id: 777 };
      drawStone(ctx, ready, 1);
      ctx.strokeStyle = "rgba(28,92,160,0.75)"; ctx.lineWidth = 3; ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(RELEASE.x + Math.cos(G.aimAngle) * 30, RELEASE.y + Math.sin(G.aimAngle) * 30);
      ctx.lineTo(RELEASE.x + Math.cos(G.aimAngle) * 58, RELEASE.y + Math.sin(G.aimAngle) * 58);
      ctx.stroke();
      // Curl indicator arc.
      if (Math.abs(G.curl) > 0.03) {
        ctx.strokeStyle = "rgba(232,69,44,0.8)"; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(RELEASE.x, RELEASE.y, STONE_R + 13,
                G.curl > 0 ? 0.25 : Math.PI - 1.15,
                G.curl > 0 ? 1.15 : Math.PI - 0.25, G.curl < 0);
        ctx.stroke();
      }
      // Power ring while charging.
      if (G.phase === "charging") {
        ctx.strokeStyle = G.power > 78 ? "#e8452c" : G.power > 45 ? "#f5b921" : "#52d273";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(RELEASE.x, RELEASE.y, STONE_R + 10, -Math.PI / 2,
                -Math.PI / 2 + (G.power / 100) * Math.PI * 2);
        ctx.stroke();
      }
    }
    if (G.screen === "playing" && G.phase === "aiAim" && G.aiShot) {
      drawPreview(G.aiShot, "rgba(181,127,8,1)");
      drawStone(ctx, { x: RELEASE.x, y: RELEASE.y, team: "ai",
                       angle: G.aiShot.angle + 0.5, id: 778 }, 1);
    }
    if (G.screen === "playing" && G.phase === "aiThink") {
      drawStone(ctx, { x: RELEASE.x, y: RELEASE.y, team: "ai", angle: 0.4, id: 778 }, 0.92);
    }

    // Sweeping broom strokes in front of the moving stone.
    if (G.phase === "moving" && G.delivered && G.delivered.active &&
        G.sweepIntensity > 0.12) {
      var d = G.delivered, sp = speedOf(d);
      if (sp > 8) {
        var ux = d.vx / sp, uy = d.vy / sp;
        var bx = d.x + ux * (STONE_R + 16), by = d.y + uy * (STONE_R + 16);
        var wobble = Math.sin(now / 28) * 15 * G.sweepIntensity;
        ctx.strokeStyle = "rgba(255,255,255," + (0.35 + G.sweepIntensity * 0.5) + ")";
        ctx.lineWidth = 4; ctx.lineCap = "round";
        for (var k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(bx - uy * (wobble + k * 9) - ux * 4, by + ux * (wobble + k * 9) - uy * 4);
          ctx.lineTo(bx - uy * (wobble + k * 9) + ux * 13, by + ux * (wobble + k * 9) + uy * 13);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(20,60,110,0.85)";
        ctx.font = "800 15px 'Avenir Next','Segoe UI',system-ui,sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(G.sweepIntensity > 0.55 ? "HURRY HARD!" : "SWEEP!",
                     d.x, d.y - STONE_R - 16);
        ctx.textAlign = "left";
      }
    }

    // Stones (sorted so lower ones overlap naturally), ghosts beneath.
    G.ghosts.forEach(function (g) { drawStone(ctx, g, Math.max(g.alpha, 0)); });
    var sorted = stones.filter(function (s) { return s.active; })
                       .slice().sort(function (a, b) { return a.y - b.y; });
    sorted.forEach(function (s) {
      var pulse = (G.screen === "summary" && G.countingIds.indexOf(s.id) >= 0)
        ? now / 240 : 0;
      drawStone(ctx, s, 1, pulse);
    });

    // Free-guard-zone marker while it is in force.
    if (G.screen === "playing" && G.deliveredCount < 5 && G.phase !== "moving") {
      ctx.fillStyle = "rgba(160,40,26,0.66)";
      ctx.font = "700 11px 'Avenir Next','Segoe UI',system-ui,sans-serif";
      ctx.fillText("FREE GUARD ZONE", HOG_X + 12, SHEET.y + SHEET.h - 14);
    }
  }
  var lastT = 0;
  function frame(t) {
    var dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    update(dt);
    draw(t);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- input ---------- */
  function canvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    return { x: (ev.clientX - rect.left) * W / rect.width,
             y: (ev.clientY - rect.top) * H / rect.height };
  }
  function aimAt(pos) {
    if (pos.x < RELEASE.x + 24) return;
    G.aimAngle = clamp(Math.atan2(pos.y - RELEASE.y, pos.x - RELEASE.x), -0.24, 0.24);
    G.previewCache = null;
  }
  canvas.addEventListener("mousemove", function (ev) {
    var pos = canvasPos(ev);
    if (G.phase === "moving" && G.delivered && G.delivered.team === "you") {
      var dx = Math.abs(pos.x - G.mouse.x);
      G.scrubEnergy = clamp(G.scrubEnergy + Math.min(dx, 70) / 70 * 0.4, 0, 1);
    }
    G.mouse.x = pos.x; G.mouse.y = pos.y;
    if (G.phase === "aim") aimAt(pos);
  });
  canvas.addEventListener("mousedown", function (ev) {
    AudioFX.init(); AudioFX.resume();
    var pos = canvasPos(ev);
    G.mouse.x = pos.x; G.mouse.y = pos.y; G.mouse.down = true;
    if (G.paused || G.helpOpen || G.screen !== "playing") return;
    if (G.phase === "aim") {
      aimAt(pos);
      G.phase = "charging"; G.power = 0; G.previewCache = null;
      renderTurn();
    } else if (G.phase === "moving") {
      G.sweepHold = true;
    }
  });
  window.addEventListener("mouseup", function () {
    G.mouse.down = false;
    G.sweepHold = false;
    if (G.phase === "charging") releaseThrow();
  });
  canvas.addEventListener("touchstart", function (ev) {
    ev.preventDefault();
    AudioFX.init(); AudioFX.resume();
    var pos = canvasPos(ev.touches[0]);
    G.mouse.x = pos.x; G.mouse.y = pos.y;
    if (G.screen !== "playing" || G.paused || G.helpOpen) return;
    if (G.phase === "aim") { aimAt(pos); G.phase = "charging"; G.power = 0; renderTurn(); }
    else if (G.phase === "moving") G.sweepHold = true;
  }, { passive: false });
  canvas.addEventListener("touchmove", function (ev) {
    ev.preventDefault();
    var pos = canvasPos(ev.touches[0]);
    if (G.phase === "moving" && G.delivered && G.delivered.team === "you") {
      G.scrubEnergy = clamp(G.scrubEnergy +
        Math.min(Math.abs(pos.x - G.mouse.x), 70) / 70 * 0.4, 0, 1);
    }
    G.mouse.x = pos.x; G.mouse.y = pos.y;
    if (G.phase === "charging") aimAt(pos);
  }, { passive: false });
  canvas.addEventListener("touchend", function (ev) {
    ev.preventDefault();
    G.sweepHold = false;
    if (G.phase === "charging") releaseThrow();
  }, { passive: false });

  function releaseThrow() {
    if (G.power < 6) {           // accidental tap: cancel, don't waste a stone
      G.phase = "aim"; G.power = 0; updatePowerUI(0); renderTurn();
      return;
    }
    var speed = powerToSpeed(G.power);
    G.power = 0; updatePowerUI(0);
    throwStone("you", G.aimAngle, speed, G.curl, null);
  }

  function setCurl(v) {
    G.curl = clamp(v, -1, 1);
    els.curlSlider.value = Math.round(G.curl * 100);
    els.curlValue.textContent = G.curl === 0 ? "0 (straight)" :
      (G.curl < 0 ? "← " : "→ ") + Math.abs(Math.round(G.curl * 100));
    ["curl-left", "curl-none", "curl-right"].forEach(function (id) {
      $(id).classList.remove("is-on");
    });
    if (G.curl <= -0.4) $("curl-left").classList.add("is-on");
    else if (G.curl >= 0.4) $("curl-right").classList.add("is-on");
    else if (G.curl === 0) $("curl-none").classList.add("is-on");
    G.previewCache = null;
  }
  $("curl-left").addEventListener("click", function () { AudioFX.init(); setCurl(-0.8); });
  $("curl-none").addEventListener("click", function () { AudioFX.init(); setCurl(0); });
  $("curl-right").addEventListener("click", function () { AudioFX.init(); setCurl(0.8); });
  els.curlSlider.addEventListener("input", function () { setCurl(els.curlSlider.value / 100); });

  window.addEventListener("keydown", function (ev) {
    if (ev.code === "Space") {
      ev.preventDefault();
      AudioFX.init(); AudioFX.resume();
      if (ev.repeat) return;
      if (G.screen === "playing" && !G.paused && !G.helpOpen) {
        if (G.phase === "aim") { G.phase = "charging"; G.power = 0; renderTurn(); }
        else if (G.phase === "moving") G.sweepHold = true;
      }
      return;
    }
    G.keys[ev.key] = true;
    var k = ev.key.toLowerCase();
    if (k === "q") setCurl(G.curl - 0.25);
    else if (k === "e") setCurl(G.curl + 0.25);
    else if (k === "h") toggleHelp();
    else if (k === "m") toggleSound();
    else if (k === "f") cycleSpeed();
    else if (k === "n") backToTitle();
    else if (k === "p" || ev.key === "Escape") {
      if (G.helpOpen) toggleHelp();
      else togglePause();
    }
  });
  window.addEventListener("keyup", function (ev) {
    G.keys[ev.key] = false;
    if (ev.code === "Space") {
      G.sweepHold = false;
      if (G.phase === "charging") releaseThrow();
    }
  });

  /* ---------- buttons & overlays ---------- */
  function pillGroup(selector, attr, apply) {
    var pills = document.querySelectorAll(selector);
    pills.forEach(function (pill) {
      pill.addEventListener("click", function () {
        pills.forEach(function (p) { p.classList.remove("is-on"); });
        pill.classList.add("is-on");
        apply(pill.getAttribute(attr));
        AudioFX.init(); AudioFX.click();
      });
    });
  }
  pillGroup(".diff-pill", "data-diff", function (v) { G.difficulty = v; });
  pillGroup(".ends-pill", "data-ends", function (v) { G.totalEnds = parseInt(v, 10); });

  $("btn-play").addEventListener("click", function () {
    AudioFX.init(); AudioFX.resume(); AudioFX.click();
    newMatch();
    toast("End 1 — you throw second, with the hammer");
  });
  els.btnNext.addEventListener("click", function () {
    AudioFX.init(); AudioFX.click();
    if (G.matchOver) { newMatch(); toast("New match — good curling!"); }
    else { G.end++; startEnd(); }
  });
  function backToTitle() {
    G.screen = "title"; G.phase = "idle"; G.stones = []; G.ghosts = [];
    G.scores = { you: [], ai: [] }; G.end = 1;
    G.thrown = { you: 0, ai: 0 }; G.countingIds = [];
    els.overlaySummary.classList.add("hidden");
    els.overlayTitle.classList.remove("hidden");
    AudioFX.setSlide(0, 0);
    renderTurn();
  }
  $("btn-new").addEventListener("click", function () { AudioFX.init(); AudioFX.click(); backToTitle(); });
  function toggleHelp() {
    G.helpOpen = !G.helpOpen;
    els.overlayHelp.classList.toggle("hidden", !G.helpOpen);
  }
  $("btn-help").addEventListener("click", function () { AudioFX.init(); toggleHelp(); });
  $("btn-close-help").addEventListener("click", toggleHelp);
  function togglePause() {
    if (G.screen !== "playing") return;
    G.paused = !G.paused;
    els.overlayPause.classList.toggle("hidden", !G.paused);
    if (G.paused) AudioFX.setSlide(0, 0);
  }
  $("btn-resume").addEventListener("click", togglePause);
  function toggleSound() {
    AudioFX.init();
    AudioFX.setMuted(!AudioFX.muted);
    els.btnSound.textContent = "Sound: " + (AudioFX.muted ? "off" : "on");
    els.btnSound.setAttribute("aria-pressed", String(!AudioFX.muted));
  }
  els.btnSound.addEventListener("click", toggleSound);
  function cycleSpeed() {
    G.speedMult = G.speedMult >= 3 ? 1 : G.speedMult + 1;
    els.btnSpeed.textContent = "Speed: " + G.speedMult + "×";
    els.btnSpeed.setAttribute("aria-pressed", String(G.speedMult > 1));
  }
  els.btnSpeed.addEventListener("click", function () { AudioFX.init(); cycleSpeed(); });

  setCurl(0);
  renderTurn();
})();
}
