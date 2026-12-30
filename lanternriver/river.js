// The playable river at the top of the page: the game's own rules (game/river_model.gd), look
// (game/board_view.gd, scenery.gd) and water (game/stream.gdshader), cut down to plain levels.
// Nothing is stored and nothing is sent.
"use strict";

// ---- rules ----

const STONE = 100, EDDY = 200, DOCK = 3;

class River {
  constructor(level) {
    Object.assign(this, { rows: level.rows, width: level.width, kind: level.kind, entries: level.entries, docks: level.docks, queues: level.queues, cost: level.send_cost || 0 });
    this.next = [];
    if (this.kind === "cross") this.next = [0, 1, 0, 1, 0, 1, 2, 3];
    else for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.width + r; c++) this.next.push(c, c + 1);
    this.s = { heads: this.queues.map(() => 0), stones: [...level.stones], filled: this.docks.map(() => 0), eddy: [-1, -1, -1], turns: level.turns, lost: false };
    this.history = [];
  }
  fork(r, c) { return r * this.width + c + (this.kind === "cross" ? 0 : r * (r - 1) / 2); }
  won(s = this.s) { return s.filled.every(f => f === DOCK); }
  can(move, s = this.s) {
    if (s.lost || this.won(s)) return false;
    if (move >= EDDY) return s.eddy[move - EDDY] >= 0 && s.turns >= this.cost;
    if (move >= STONE) return move - STONE < s.stones.length && s.turns > 0;
    return s.heads[move] < this.queues[move].length;
  }
  moves(s) {
    const all = [...this.queues.keys(), EDDY, EDDY + 1, EDDY + 2, ...s.stones.map((_, f) => STONE + f)];
    return all.filter(m => this.can(m, s));
  }
  play(move) {
    if (!this.can(move)) return null;
    this.history.push(copy(this.s));
    return this.apply(move, this.s);
  }
  apply(move, s) {
    if (move >= STONE && move < EDDY) {
      s.stones[move - STONE] ^= 1;
      s.turns--;
      return { turn: move - STONE };
    }
    let colour, home, slot = -1;
    if (move >= EDDY) {
      slot = move - EDDY;
      colour = s.eddy[slot] >> 4;
      home = s.eddy[slot] & 15;
      s.eddy[slot] = -1;
      s.turns -= this.cost;
    } else {
      home = move;
      colour = this.queues[home][s.heads[home]++];
    }
    let c = this.entries[home];
    const forks = [], cols = [c];
    for (let r = 0; r < this.rows; r++) {
      const f = this.fork(r, c);
      forks.push(f);
      c = this.next[2 * f + s.stones[f]];
      s.stones[f] ^= 1;
      cols.push(c);
    }
    const ev = { colour, home, from: slot, forks, cols, dock: c, end: "dock", closes: false };
    if (this.docks[c] === colour && s.filled[c] < DOCK) {
      ev.closes = ++s.filled[c] === DOCK;
      return ev;
    }
    ev.slot = s.eddy.indexOf(-1);
    if (ev.slot < 0) { s.lost = true; ev.end = "lost"; }
    else { s.eddy[ev.slot] = colour * 16 + home; ev.end = "eddy"; }
    return ev;
  }
  undo() {
    if (!this.history.length) return false;
    this.s = this.history.pop();
    return true;
  }
  // can it still be won? Undo glows when it can't
  hope() {
    const seen = new Set();
    const search = s => {
      if (this.won(s)) return true;
      const key = String.fromCharCode(...s.heads, 99, ...s.stones, 99, ...[...s.eddy].sort((a, b) => a - b).map(e => e + 1), s.turns);
      if (seen.has(key)) return false;
      if (seen.size > 40000) return true;   // too many to look through: don't claim anything
      seen.add(key);
      return this.moves(s).some(m => { const t = copy(s); this.apply(m, t); return search(t); });
    };
    return this.s.eddy.filter(e => e >= 0).length * this.cost <= this.s.turns && search(this.s);
  }
}
const copy = s => ({ heads: [...s.heads], stones: [...s.stones], filled: [...s.filled], eddy: [...s.eddy], turns: s.turns, lost: s.lost });
if (typeof module !== "undefined") module.exports = { River };

// ---- the page ----

if (typeof document !== "undefined") (() => {
  const $ = id => document.getElementById(id);
  const hero = $("hero"), board = $("board"), taps = $("taps"), bubble = $("bubble"), hint = $("hint"), done = $("done");
  const LEVELS = JSON.parse($("levels").textContent);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const NAMES = ["gold", "red", "green", "purple", "blue"];
  const COLOURS = [[255, 169, 40], [255, 91, 120], [95, 216, 115], [184, 134, 255], [92, 200, 255]];
  const CANDLE = [255, 180, 90];
  const ENTRY = 0.525, ROW = 0.5, LAST = 0.5, MISS = 0.69, SPACING = 0.21, DOCKED = 0.67;
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const at = (x, y) => ({ x, y });
  const between = (a, b, t) => at(mix(a.x, b.x, t), mix(a.y, b.y, t));
  const cubic = (a, b, c, d, t) => {
    const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return at(a.x * k[0] + b.x * k[1] + c.x * k[2] + d.x * k[3], a.y * k[0] + b.y * k[1] + c.y * k[2] + d.y * k[3]);
  };
  const bend = (a, b, t) => { const h = (b.y - a.y) / 2; return cubic(a, at(a.x, a.y + h), at(b.x, b.y - h), b, t); };
  const curve = (a, b) => Array.from({ length: 33 }, (_, i) => bend(a, b, i / 32));
  const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  const art = {};
  const load = (name, ext = "webp") => new Promise(ok => { const i = new Image(); i.onload = i.onerror = ok; i.src = `img/${name}.${ext}`; art[name] = i; });

  // darker copies, made once (Safari can't darken while it draws)
  const darken = (picture, by) => {
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = picture.width; c.height = picture.height;
    g.drawImage(picture, 0, 0); g.globalCompositeOperation = "source-atop"; g.fillStyle = `rgba(6,4,14,${by})`; g.fillRect(0, 0, c.width, c.height);
    return c;
  };

  let river, which = 0, step = 0, home = 0;            // home: lanterns brought home on this page
  let s = 1, W = 0, H = 0, area, lay;                   // everything below is in the game's units; s turns them into pixels
  let lanterns = [], drifts = [], held = [], sent = [], ripples = [], angle = [], shake = {}, glow = [];
  let time = 0, clock = 0, seen = true, stuck = false, over = false;

  // ---- layout ----

  function measure() {
    const box = hero.getBoundingClientRect(), b = board.getBoundingClientRect();
    s = Math.min(b.width / (river.docks.length > 3 ? 690 : 600), b.height / 900);
    W = box.width / s; H = box.height / s;
    area = { x: (b.left - box.left) / s, y: (b.top - box.top) / s, w: b.width / s, h: b.height / s };
    const cx = area.x + area.w / 2, longest = Math.max(...river.queues.map(q => q.length)), n = river.docks.length;
    const gap = 165, gutter = Math.min(70, area.h * 0.33 / longest);
    const clear = b.width / 2 - 138 * s < 215 ? 66 / s : 0;   // no room beside the buttons: the eddy goes above them
    const eddy = at(cx, area.y + area.h - 78 - clear), front = area.y + 46 + gutter * (longest - 1), dockY = eddy.y - 232;
    const first = front + (dockY - front) * (river.rows > 1 ? 0.36 : 0.44), drop = (dockY - first) / (river.rows + 0.12);
    const forks = [];
    for (let r = 0; r < river.rows; r++) {
      const count = river.kind === "cross" ? river.width : river.width + r, g = river.kind === "cross" ? gap * 2 : gap;
      forks.push(Array.from({ length: count }, (_, c) => at(cx + (c - (count - 1) / 2) * g, first + r * drop)));
    }
    const docks = river.docks.map((_, d) => at(cx + (d - (n - 1) / 2) * gap, dockY));
    const queues = [], inlets = [];
    river.queues.forEach((_, q) => {
      const mates = river.entries.map((e, i) => i).filter(i => river.entries[i] === river.entries[q]);
      const fork = forks[0][river.entries[q]];
      const p = at(fork.x + (mates.indexOf(q) - (mates.length - 1) / 2) * 128, front);
      queues.push(p);
      inlets.push([...curve(at(p.x, front - gutter * (longest - 1) - 60), p), ...curve(p, fork)]);
    });
    lay = { cx, gutter, eddy, forks, docks, queues, inlets, stones: forks.flat(), channels: [] };
    forks.forEach((row, r) => row.forEach(f => {
      for (let d = 0; d < 2; d++) lay.channels.push(curve(f, below(r, river.next[lay.channels.length])));
    }));
    lay.shore = x => dockY - 44 + 6 * Math.sin(x * 0.021 + 1) + 4 * Math.sin(x * 0.047);
    const sharp = Math.min(devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(5e6 / (box.width * box.height))));
    for (const id of ["bank", "water", "leaves", "things"]) { const c = $(id); c.width = Math.round(box.width * sharp); c.height = Math.round(box.height * sharp); }
    lay.zoom = s * sharp;
    drawBank(); drawLeaves(); water.shape();
    placeTaps();
  }
  const below = (r, col) => r + 1 < river.rows ? lay.forks[r + 1][col] : at(lay.docks[col].x, lay.docks[col].y - 62);
  const inQueue = (q, i) => at(lay.queues[q].x, lay.queues[q].y - lay.gutter * i);
  const inDock = (d, i) => at(lay.docks[d].x + (i - 1) * 47, lay.docks[d].y - 26);
  const inEddy = i => at(lay.eddy.x + (i - 1) * 88, lay.eddy.y);

  // ---- the bank and the leaves, drawn once ----

  function pen(id) { const g = $(id).getContext("2d"); g.setTransform(lay.zoom, 0, 0, lay.zoom, 0, 0); g.clearRect(0, 0, W, H); return g; }

  function plant(g, what, p, k, flip) {
    const w = art.plants.width / 6, h = art.plants.height / 2;
    g.save(); g.translate(p.x, p.y); g.scale(flip ? -k : k, k);
    g.drawImage(art.plants, what % 6 * w, Math.floor(what / 6) * h, w, h, -60, -84, 120, 120);
    g.restore();
  }

  function drawBank() {
    const g = pen("bank"), roll = dice(7);
    for (let y = 0; y < H; y += 240) for (let x = 0; x < W; x += 240) g.drawImage(art.lawn, x, y, 240.5, 240.5);
    const paths = [...lay.inlets, ...lay.channels];
    g.lineCap = g.lineJoin = "round";
    for (const [wide, paint, off] of [[94, "#286243", 7], [84, "#8fd062", 0], [74, "#6f5540", 1]]) {
      g.strokeStyle = g.fillStyle = paint; g.lineWidth = wide;
      for (const p of paths) { g.beginPath(); p.forEach(q => g.lineTo(q.x, q.y + off)); g.stroke(); }
      g.beginPath();
      for (let x = -20; x <= W + 20; x += 12) g.lineTo(x, lay.shore(x) + off - (wide - 64) / 2);
      g.lineTo(W + 20, H); g.lineTo(-20, H); g.fill();
    }
    // plants where there is dry land with room for them, and no words
    const to = lay.docks[0].y - 70, from = area.y, box = hero.getBoundingClientRect(), spots = [];
    const words = [...hero.querySelectorAll("[data-clear]")].map(e => e.getBoundingClientRect()).map(r => [(r.left - box.left) / s - 50, (r.top - box.top) / s - 10, (r.right - box.left) / s + 50, (r.bottom - box.top) / s + 70]);
    for (let i = 0; i < 420 * Math.max(1, W / 700); i++) {
      const p = at(roll() * W, mix(from, to, roll()));
      if (words.some(r => p.x > r[0] && p.x < r[2] && p.y > r[1] && p.y < r[3])) continue;
      let room = to + 34 - p.y, apart = 1e3;
      for (const path of paths) for (const q of path) room = Math.min(room, Math.hypot(p.x - q.x, p.y - q.y));
      for (const o of spots) apart = Math.min(apart, Math.hypot(p.x - o.x, p.y - o.y));
      if (room > 88 && apart > 78) spots.push({ ...p, big: true });
      else if (room > 58 && apart > 54) spots.push(p);
    }
    for (const o of spots.sort((a, b) => a.y - b.y)) {
      const k = 0.85 + 0.25 * roll(), n = Math.floor(roll() * 6);
      if (o.big) plant(g, [0, 1, 0, 2, 3, 1][n], at(o.x, o.y + 16), k * 1.14);
      else plant(g, [8, 9, 10, 11, 4, 5][n], at(o.x, o.y + 6), k, n > 3 && roll() < 0.5);
    }
  }

  function drawLeaves() {
    const g = pen("leaves");
    for (let foot = area.y + 36; foot > 0; foot -= 215) for (let x = -((foot * 7) % 480); x < W; x += 480) g.drawImage(art.canopy, x, foot - 340, 480.5, 340);
  }

  // ---- water ----

  const water = (() => {
    const gl = $("water").getContext("webgl", { premultipliedAlpha: true, antialias: true });
    if (!gl || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision) return plainWater();
    const program = gl.createProgram();
    for (const [kind, id] of [[gl.VERTEX_SHADER, "vertex"], [gl.FRAGMENT_SHADER, "fragment"]]) {
      const sh = gl.createShader(kind);
      gl.shaderSource(sh, $(id).textContent.trim()); gl.compileShader(sh); gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(program)); return plainWater(); }
    gl.useProgram(program);
    const u = name => gl.getUniformLocation(program, name), buffer = gl.createBuffer();
    const places = Object.fromEntries(["size", "time", "live", "seed", "mode", "shore", "foot"].map(n => [n, u(n)]));
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [name, off] of [["place", 0], ["uv", 8]]) { const a = gl.getAttribLocation(program, name); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 16, off); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let parts = [];
    return {
      ready() {
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, art.water);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      },
      shape() {
        const data = [];
        parts = [];
        const add = points => { parts.push([data.length / 4, points.length]); points.forEach(p => data.push(...p)); };
        const strip = path => {
          let down = 0;
          add(path.flatMap((p, i) => {
            const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            if (i) down += Math.hypot(p.x - a.x, p.y - a.y);
            const x = (b.y - a.y) / l * 32, y = -(b.x - a.x) / l * 32;
            return [[p.x - x, p.y - y, 0, down], [p.x + x, p.y + y, 1, down]];
          }));
        };
        const top = lay.docks[0].y - 64;
        add([[0, top, 0, top], [W, top, W, top], [0, H, 0, H], [W, H, W, H]]);
        lay.inlets.forEach(strip);
        lay.channels.forEach((p, k) => strip(k >= lay.channels.length - 2 * lay.forks.at(-1).length ? [...p, at(p[32].x, p[32].y + 26)] : p));
        const e = lay.eddy;
        add([[e.x - 172, e.y - 74, -1, -1], [e.x + 172, e.y - 74, 1, -1], [e.x - 172, e.y + 74, -1, 1], [e.x + 172, e.y + 74, 1, 1]]);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.uniform2f(places.size, W, H); gl.uniform1f(places.shore, lay.docks[0].y - 44); gl.uniform1f(places.foot, H);
      },
      draw() {
        const part = (i, mode, live, seed) => {
          gl.uniform1f(places.mode, mode); gl.uniform1f(places.live, live); gl.uniform1f(places.seed, seed);
          gl.drawArrays(gl.TRIANGLE_STRIP, ...parts[i]);
        };
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(places.time, time * (calm.matches ? 0.3 : 1));
        part(0, 1, 0, 0);
        lay.inlets.forEach((_, i) => part(1 + i, 0, 0, i));
        for (const live of [0, 1]) for (let f = lay.stones.length - 1; f >= 0; f--) {
          const k = 2 * f + (live ? shown(f) : 1 - shown(f));
          part(1 + lay.inlets.length + k, 0, live, k + 5);
        }
        part(parts.length - 1, 2, 0, 3);
      },
    };
  })();

  // for a browser without WebGL: the same places in plain blue
  function plainWater() {
    let g;
    return {
      ready() {},
      shape() { g = pen("water"); },
      draw() {
        g.clearRect(0, 0, W, H); g.fillStyle = "#0f5b98"; g.lineCap = "butt"; g.lineWidth = 64;
        g.beginPath(); for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, lay.shore(x)); g.lineTo(W, H); g.lineTo(0, H); g.fill();
        const line = (p, paint) => { g.strokeStyle = paint; g.beginPath(); p.forEach(q => g.lineTo(q.x, q.y)); g.stroke(); };
        lay.inlets.forEach(p => line(p, "#1a5f92"));
        for (const live of [0, 1]) lay.stones.forEach((_, f) => line(lay.channels[2 * f + (live ? shown(f) : 1 - shown(f))], live ? "#1c93d6" : "#1a5f92"));
      },
    };
  }

  // ---- playing ----

  function start(i) {
    which = i; step = 0; over = false; stuck = false; clearTimeout(soon); say("");
    river = new River(LEVELS[i]);
    drifts = []; held = []; sent = []; ripples = []; shake = {};
    glow = river.docks.map(() => 0);
    measure();
    lanterns = river.queues.flatMap((q, home) => q.map((colour, i) => ({ colour, home, place: "queue", size: 1, alpha: 1, lit: 0, ...at(inQueue(home, i).x, inQueue(home, i).y - 40 - 22 * i) })));
    lanterns.forEach((l, id) => l.id = id);
    angle = river.s.stones.map(d => d ? -0.72 : 0.72);
    $("title").textContent = `Level ${LEVELS[i].number}: ${LEVELS[i].title}`;
    $("tier").textContent = LEVELS[i].tier;
    done.hidden = true;
    refresh();
  }

  const guide = () => LEVELS[which].guide?.[step];
  const waiting = q => lanterns.filter(l => l.home === q && l.place === "queue");
  const lined = q => waiting(q).sort((a, b) => a.id - b.id);

  function tap(move) {
    if (over) return;
    const g = guide();
    if (g && g.move >= 0 && g.move !== move) { shake[g.move] = 0.4; return; }   // one thing at a time while it is being explained
    const ev = river.play(move);
    if (!ev) {
      shake[move] = 0.3;
      say(river.s.turns ? "" : "No turns left. Undo is always free.");
      return;
    }
    if ("turn" in ev) {
      const turn = { fork: ev.turn, wait: drifts.filter(d => ahead(d, ev.turn)) };
      if (turn.wait.length) held.push(turn);
      sent.push({ turn });
      ripple(lay.stones[ev.turn], [255, 236, 204]);
      bell(392, 0.5);
    } else {
      const l = ev.from >= 0 ? lanterns.find(o => o.place === "eddy" && o.slot === ev.from) : lined(ev.home)[0];
      l.place = "drift";
      const last = drifts.at(-1);
      drifts.push({ l, ev, t: last ? Math.min(0, last.t - SPACING) : 0, passed: 0, from: at(l.x, l.y), missed: false, spot: river.s.filled[ev.dock] - 1 });
      sent.push({ l, ev });
      ripple(l, COLOURS[l.colour]);
      bell(523, 0.8);
    }
    if (g) step++;
    say("");
    think();
    refresh();
  }

  function undo() {
    if (over || !river.undo()) return;
    const m = sent.pop();
    if (m.turn) { held = held.filter(h => h !== m.turn); ripple(lay.stones[m.turn.fork], [255, 236, 204]); }
    else {
      drifts = drifts.filter(d => d.l !== m.l);
      m.l.place = m.ev.from >= 0 ? "eddy" : "queue";
      if (m.ev.from >= 0) m.l.slot = m.ev.from;
    }
    if (LEVELS[which].guide && step > 0 && sent.length < LEVELS[which].guide.length - 1) step = sent.length;
    say("");
    think();
    refresh();
  }

  let soon;
  function think() {   // just after the tap, so the lantern is off at once
    clearTimeout(soon);
    soon = setTimeout(() => {
      stuck = !river.won() && !river.hope();
      if (stuck) say("The river can’t be finished from here. Undo until the glow fades.");
      $("undo").classList.toggle("glow", stuck);
    }, 60);
  }

  function say(words) { hint.textContent = words; }

  const ahead = (d, f) => d.ev.forks.indexOf(f) >= d.passed && d.ev.forks.includes(f);
  // what a stone shows: where the rules have it, less what hasn't happened on screen yet
  const shown = f => (river.s.stones[f] + drifts.filter(d => ahead(d, f)).length + held.filter(h => h.fork === f).length) % 2;
  const ripple = (p, c) => ripples.push({ x: p.x, y: p.y, c, t: 0 });

  // ---- moving ----

  function advance(dt) {
    time += dt;
    const pace = dt * (river.won() ? 1.7 : 1);
    ripples = ripples.filter(r => (r.t += dt) < 1.1);
    for (const k in shake) if ((shake[k] -= dt) <= 0) delete shake[k];
    for (const d of [...drifts]) drift(d, pace);
    held = held.filter(h => h.wait.some(d => drifts.includes(d) && ahead(d, h.fork)));
    angle = angle.map((a, f) => mix(a, shown(f) ? -0.72 : 0.72, 1 - Math.exp(-16 * dt)));
    const k = 1 - Math.exp(-11 * dt), rest = (l, p, size) => { l.x = mix(l.x, p.x, k); l.y = mix(l.y, p.y, k); l.size = mix(l.size, size, k); l.alpha = mix(l.alpha, 1, k); };
    river.queues.forEach((_, q) => lined(q).forEach((l, i) => rest(l, inQueue(q, i), 1)));
    river.docks.forEach((colour, d) => lanterns.filter(l => l.place === "dock" && l.dock === d).forEach(l => rest(l, inDock(d, l.spot), DOCKED)));
    for (const l of lanterns) {
      if (l.place === "eddy") rest(l, inEddy(l.slot), 1);
      const first = l.place === "queue" && lined(l.home)[0] === l;
      l.lit = mix(l.lit, l.place === "drift" ? 1 : first ? 0.75 : l.place === "dock" ? 0.7 : 0.22, 1 - Math.exp(-6 * dt));
    }
    glow = glow.map((g, d) => mix(g, full(d) ? 1 : 0, 1 - Math.exp(-4 * dt)));
    if (!over && river.won() && !drifts.length) win();
  }
  const full = d => lanterns.filter(l => l.place === "dock" && l.dock === d).length === DOCK;

  function drift(d, dt) {
    d.t += dt;
    if (d.t <= 0) return;
    const { l, ev } = d, dock = lay.docks[ev.dock];
    if (d.missed) {
      const x = Math.min(1, d.t / MISS), side = Math.sign(lay.eddy.x - dock.x) || 1, turn = at(dock.x + side * 82, dock.y + 20);
      const to = ev.end === "eddy" ? inEddy(ev.slot) : at(lay.eddy.x, lay.eddy.y - 84);
      Object.assign(l, cubic(at(dock.x, dock.y - 62), turn, at(turn.x, turn.y + 80), to, smooth(0, 1, x)));
      if (x >= 1) { drifts = drifts.filter(o => o !== d); l.place = ev.end; l.slot = ev.slot; ripple(l, COLOURS[l.colour]); refresh(); }
      return;
    }
    const whole = ENTRY + ROW * (river.rows - 1) + LAST, x = Math.min(1, d.t / whole), now = mix(x, smooth(0, 1, x), 0.7) * whole;
    const leg = now < ENTRY ? 0 : Math.min(river.rows, 1 + Math.floor((now - ENTRY) / ROW));
    const u = leg ? Math.min(1, (now - ENTRY - (leg - 1) * ROW) / (leg === river.rows ? LAST : ROW)) : now / ENTRY;
    while (d.passed < leg) ripple(lay.stones[ev.forks[d.passed++]], [255, 236, 204]);
    l.alpha = 1;
    if (!leg) {
      const fork = lay.forks[0][ev.cols[0]];
      if (ev.from < 0) Object.assign(l, bend(d.from, fork, u));
      else if (u < 0.45) l.alpha = 1 - u / 0.45;       // sinks in the eddy, and comes up at the top
      else { const k = (u - 0.45) / 0.55; Object.assign(l, bend(between(lay.queues[ev.home], fork, 0.3), fork, k)); l.alpha = Math.min(1, k * 2); }
    } else {
      const a = lay.forks[leg - 1][ev.cols[leg - 1]], b = below(leg - 1, ev.cols[leg]);
      if (leg === river.rows && ev.end === "dock") {
        l.size = mix(1, DOCKED, smooth(0.6, 1, u));
        Object.assign(l, between(bend(a, b, Math.min(1, u / 0.85)), inDock(ev.dock, d.spot), smooth(0.7, 1, u)));
      } else Object.assign(l, bend(a, b, u));
    }
    if (x < 1) return;
    if (ev.end === "dock") {
      drifts = drifts.filter(o => o !== d);
      l.place = "dock"; l.dock = ev.dock; l.spot = d.spot;
      ripple(l, COLOURS[l.colour]);
      bell(ev.closes ? 784 : 659, 1);
      refresh();
    } else { d.missed = true; d.t = 0; bell(330, 0.6); }
  }

  // ---- drawing ----

  const tint = (c, a) => `rgba(${c.map(Math.round)},${a})`;
  const halos = {};
  function halo(g, p, w, h, c, a) {
    const key = c.map(Math.round).join();
    if (!halos[key]) {
      const i = halos[key] = document.createElement("canvas"); i.width = i.height = 64;
      const k = i.getContext("2d"), r = k.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, tint(c, 0.85)); r.addColorStop(0.42, tint(c, 0.28)); r.addColorStop(1, tint(c, 0));
      k.fillStyle = r; k.fillRect(0, 0, 64, 64);
    }
    g.globalAlpha = Math.min(1, a); g.drawImage(halos[key], p.x - w / 2, p.y - h / 2, w, h); g.globalAlpha = 1;
  }
  const SHADE = [3, 14, 42], warm = c => COLOURS[c].map((v, i) => mix(v, CANDLE[i], 0.5));
  const wobble = k => k in shake ? Math.sin(shake[k] * 45) * 6 : 0;

  function lantern(g, colour, look, a = 1, sheet = art.lanterns) {
    const w = art.lanterns.width / 2, h = art.lanterns.height / 5;
    g.globalAlpha = a; g.drawImage(sheet, look * w, colour * h, w, h, -44.2, -49.4, 88.4, 98.8); g.globalAlpha = 1;
  }
  function stone(g, part, dim) {
    const w = art.stones.width / 4;
    g.drawImage(dim ? art.spent : art.stones, part * w, 0, w, art.stones.height, -38, -38, 76, 76);
  }
  function put(g, p, size, turn, paint) { g.save(); g.translate(p.x, p.y); g.rotate(turn); g.scale(size, size); paint(); g.restore(); }

  function draw() {
    water.draw();
    const g = pen("things"), g0 = guide(), usable = river.s.turns > 0 && !river.won();
    // dots tell the streams apart, and say which one a lantern in the eddy goes back to
    const dots = (p, n) => { g.fillStyle = "rgba(255,255,255,.9)"; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(p.x + (i - (n - 1) / 2) * 10, p.y, 3.2, 0, 7); g.fill(); } };
    lay.queues.forEach((p, q) => dots(at(p.x, p.y + 56), q + 1));
    g.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) if (!lanterns.some(l => l.place === "eddy" && l.slot === i)) { const p = inEddy(i); g.strokeStyle = "rgba(217,247,255,.5)"; g.beginPath(); g.arc(p.x, p.y, 25, 0, 7); g.stroke(); }
    for (const r of ripples) for (let j = 0; j < 2; j++) { g.strokeStyle = tint(r.c, (1 - r.t / 1.1) * 0.45); g.beginPath(); g.arc(r.x, r.y, (18 + 56 * r.t) * (1 - 0.35 * j), 0, 7); g.stroke(); }
    lay.docks.forEach((p, d) => {
      const colour = river.docks[d], w = art.decks.width / 5;
      if (glow[d] > 0.01) halo(g, at(p.x, p.y + 10), 310, 310, warm(colour), 0.5 * glow[d]);
      halo(g, at(p.x, p.y + 94), 193, 84, SHADE, 0.8);
      g.drawImage(art.decks, colour * w, 0, w, art.decks.height, p.x - 88, p.y - 72, 176, 176);
      for (let i = 0; i < DOCK; i++) if (!lanterns.some(l => l.place === "dock" && l.dock === d && l.spot === i))
        put(g, inDock(d, i), DOCKED, 0, () => lantern(g, colour, 0, 0.75, art.unlit));
      put(g, at(p.x, p.y + 35), 0.8, 0, () => { lantern(g, colour, 0); lantern(g, colour, 1, glow[d]); });
    });
    lay.stones.forEach((p, f) => {
      p = at(p.x + wobble(STONE + f), p.y);
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i - 1) * 1.15 + 0.12 * Math.sin(time * 1.7 + i);
        g.strokeStyle = "rgba(234,250,255,.75)"; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, 35 + 2.5 * Math.sin(time * 2.4 + i * 2 + f), a - 0.42, a + 0.42); g.stroke();
      }
      halo(g, at(p.x, p.y + 10), 84, 84, SHADE, 0.9);
      put(g, p, 1, 0, () => stone(g, 0, !usable));
      put(g, p, 1, angle[f], () => stone(g, 1, !usable));
      if (shown(f) !== river.s.stones[f]) { g.fillStyle = "#ffeccc"; g.beginPath(); g.arc(p.x + (river.s.stones[f] ? 27 : -27), p.y + 27, 6, 0, 7); g.fill(); }
    });
    for (const l of [...lanterns].sort((a, b) => (a.place === "drift") - (b.place === "drift") || b.id - a.id)) {
      if (l.place === "lost") continue;
      const shaken = l.place === "eddy" ? wobble(EDDY + l.slot) : l.place === "queue" && lined(l.home)[0] === l ? wobble(l.home) : 0;
      const p = at(l.x + Math.sin(time * 1.3 + l.id * 1.9) * 1.6 + shaken, l.y + Math.sin(time * 1.7 + l.id) * 2);
      const flame = (l.place === "dock" ? Math.max(l.lit, glow[l.dock]) : l.lit) * (calm.matches ? 0.95 : 0.9 + 0.06 * Math.sin(time * 7.3 + l.id * 2.1) + 0.04 * Math.sin(time * 12.7 + l.id * 4.7));
      if (l.place !== "dock") halo(g, at(p.x + 4, p.y + 30 * l.size), 74 * l.size, 40 * l.size, SHADE, 0.75 * l.alpha);
      halo(g, p, 160 * l.size, 160 * l.size, warm(l.colour), (0.14 + 0.44 * flame) * l.alpha);
      put(g, p, l.size, Math.sin(time * 1.1 + l.id * 2.3) * 0.05, () => { lantern(g, l.colour, 0, l.alpha); lantern(g, l.colour, 1, flame * l.alpha); });
      g.globalCompositeOperation = "lighter";
      halo(g, at(p.x, p.y + 5), 190 * l.size, 190 * l.size, warm(l.colour), 0.21 * (0.25 + 0.75 * flame) * l.alpha);
      g.globalCompositeOperation = "source-over";
      if (l.place === "eddy") dots(at(p.x, p.y + 57), l.home + 1);
    }
    if (g0 && g0.move >= 0 && !drifts.length) {
      const p = spot(g0.move), r = 50 + (calm.matches ? 0 : 5 * Math.sin(time * 4));
      g.strokeStyle = "#ffe08a"; g.lineWidth = 5; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.stroke();
    }
  }
  const spot = move => move >= EDDY ? inEddy(move - EDDY) : move >= STONE ? lay.stones[move - STONE] : lay.queues[move];

  // ---- everything that can be tapped is a real button over the picture ----

  function placeTaps() {
    const want = [...river.queues.keys(), ...lay.stones.map((_, f) => STONE + f), EDDY, EDDY + 1, EDDY + 2];
    if (taps.dataset.for !== String(which)) {
      taps.replaceChildren(...want.map(move => { const b = document.createElement("button"); b.type = "button"; b.dataset.move = move; b.onclick = () => tap(move); return b; }));
      taps.dataset.for = which;
    }
    for (const b of taps.children) {
      const move = +b.dataset.move, p = spot(move);
      let w = 104, top = p.y - 52, high = 104;
      if (move < STONE) { w = 122; top = inQueue(move, river.queues[move].length - 1).y - 50; high = p.y + 60 - top; }
      if (move >= EDDY) { w = 88; }
      Object.assign(b.style, { left: `${(p.x - w / 2) * s}px`, top: `${top * s}px`, width: `${w * s}px`, height: `${high * s}px` });
    }
  }

  function refresh() {
    for (const b of taps.children) {
      const move = +b.dataset.move;
      let words;
      if (move >= EDDY) { const e = river.s.eddy[move - EDDY]; b.hidden = e < 0 || !lanterns.some(l => l.place === "eddy" && l.slot === move - EDDY); words = e < 0 ? "" : `Send the ${NAMES[e >> 4]} lantern back upstream`; }
      else if (move >= STONE) words = `Turn stone ${move - STONE + 1}, pointing ${river.s.stones[move - STONE] ? "right" : "left"}`;
      else { const line = river.queues[move].slice(river.s.heads[move]); b.hidden = !line.length; words = line.length ? `Stream ${move + 1}: let the ${NAMES[line[0]]} lantern go. ${line.length} waiting` : ""; }
      b.setAttribute("aria-label", words);
    }
    $("turns").replaceChildren(...Array.from({ length: LEVELS[which].turns }, (_, i) => { const e = document.createElement("i"); e.className = i < river.s.turns ? "gem" : "gem spent"; return e; }));
    $("turns").setAttribute("aria-label", `${river.s.turns} turns left`);
    $("undo").disabled = !river.history.length || over;
    $("undo").classList.toggle("glow", stuck);
    const g = guide();
    bubble.hidden = !g || over;
    if (!bubble.hidden) {
      bubble.textContent = g.say.replace(/\n/g, " ");
      // over the lanterns still waiting, so the one to tap, the stones, the docks and the eddy stay in view
      const points = g.move >= 0 && g.move < STONE, x0 = points ? lay.queues[g.move].x : lay.cx;
      const half = Math.min(165, board.clientWidth / 2 - 8), mid = area.x * s + board.clientWidth / 2, room = board.clientWidth / 2 - half - 8;
      const x = Math.min(mid + room, Math.max(mid - room, x0 * s));
      Object.assign(bubble.style, { width: `${half * 2}px`, left: `${x - half}px`, top: `${(lay.queues[0].y - 64) * s}px` });
      bubble.style.setProperty("--tip", `${x0 * s - x + half}px`);
      bubble.className = points ? "bubble" : "bubble plain";
    }
  }

  function win() {
    over = true;
    home += lanterns.length;
    refresh();
    const praise = ["Well done!", "Excellent!", "Nice job!", "Way to go!"], last = which === LEVELS.length - 1;
    $("praise").textContent = praise[Math.floor(Math.random() * praise.length)];
    $("next-words").textContent = last
      ? "That one was rated Medium. The app has 248 more rivers, up to Hard+, and a new one every day."
      : "That was the first of 250, and the easiest. Want to see what a later one is like?";
    $("again").textContent = last ? "Start over" : "Try a harder river";
    $("tally").textContent = `You’ve brought ${home} lanterns home. ${last ? 248 : 249} rivers to go.`;
    setTimeout(() => { done.hidden = false; $("done-buy").focus({ preventScroll: true }); }, 700);
  }

  // ---- bells, only if asked for ----

  let audio = null;
  $("sound").onclick = e => {
    const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
    e.currentTarget.setAttribute("aria-pressed", on);
    e.currentTarget.textContent = on ? "Bells on" : "Bells off";
    if (on) { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); bell(523, 1); }
  };
  function bell(pitch, loud) {
    if (!audio || $("sound").getAttribute("aria-pressed") !== "true") return;
    const now = audio.currentTime;
    for (const [of, level, ring] of [[1, 0.2, 2.6], [2.01, 0.07, 1.7], [2.76, 0.045, 1.1], [5.4, 0.015, 0.5]]) {
      const o = audio.createOscillator(), v = audio.createGain();
      o.frequency.value = pitch * of;
      v.gain.setValueAtTime(0, now); v.gain.linearRampToValueAtTime(level * loud, now + 0.006); v.gain.exponentialRampToValueAtTime(1e-4, now + ring);
      o.connect(v).connect(audio.destination); o.start(now); o.stop(now + ring);
    }
  }

  // ---- off we go ----

  $("undo").onclick = undo;
  $("restart").onclick = () => start(which);
  $("again").onclick = () => { start(which === LEVELS.length - 1 ? 0 : which + 1); board.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" }); };

  Promise.all([load("lanterns"), load("decks"), load("stones"), load("plants"), load("canopy"), load("lawn"), load("water", "png")]).then(() => {
    art.unlit = darken(art.lanterns, 0.7);
    art.spent = darken(art.stones, 0.3);
    water.ready();
    start(0);
    hero.classList.add("ready");
    let size = "";
    new ResizeObserver(() => { const now = `${hero.clientWidth}x${hero.clientHeight}`; if (now !== size) { size = now; measure(); refresh(); } }).observe(hero);
    new IntersectionObserver(e => seen = e[0].isIntersecting).observe(hero);
    const frame = t => { const dt = Math.min(0.05, (t - clock) / 1000 || 0); clock = t; if (seen) { advance(dt); draw(); } requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  });

  // the small bar with the button shows only while neither of the big ones does
  const showing = new Set();
  const eye = new IntersectionObserver(list => { list.forEach(e => e.isIntersecting ? showing.add(e.target) : showing.delete(e.target)); $("bar").classList.toggle("up", !showing.size); });
  document.querySelectorAll("[data-buy], #board").forEach(e => eye.observe(e));
})();
