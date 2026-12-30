// The playable pool at the top of the page: the game's own rules (game/tide_model.gd, why.gd), look (pool_view.gd,
// drift_view.gd) and water (pool.gdshader and its two helpers, in index.html). Nothing is stored and nothing is sent.
// tools/test_site.js checks the rules here against every level of the game.
"use strict";

// ---- rules ----

const W = 7, H = 8, CELLS = W * H, OPEN = 7, SAND = 8;
const RIGHT = 0, DOWN = 1, LEFT = 2, UP = 3, NAMES = ["right", "down", "left", "up"];
const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]];

class Pool {
  constructor(rows) {
    this.cells = [...rows.join("")].map(c => c === "." ? OPEN : c === "#" ? SAND : +c);
    this.history = [];
    this.ways = this.solve();
  }
  key(cells = this.cells) { return cells.map(c => c === OPEN ? "." : c === SAND ? "#" : c).join(""); }
  left(cells = this.cells) { return cells.filter(c => c < OPEN).length; }
  won() { return this.left() === 0; }
  /** What a tide would do: [] if nothing can move, else waves of {slides: Map(from, to), cleared: cells}. */
  look(way, cells = this.cells) {
    const waves = [], now = [...cells];
    for (;;) {
      const slides = slide(now, way);
      if (!slides.size) break;
      const cleared = lines(now);
      for (const c of cleared) now[c] = OPEN;
      waves.push({ slides, cleared });
      if (!cleared.length) break;
    }
    waves.end = now;
    return waves;
  }
  run(way) {
    const waves = this.look(way);
    if (waves.length) { this.history.push(this.cells); this.cells = waves.end; }
    return waves;
  }
  undo() { if (!this.history.length) return false; this.cells = this.history.pop(); return true; }
  /** Every position the pool can still be won from, and how many tides that takes. */
  solve() {
    const from = new Map(), seen = new Set([this.key()]), line = [this.cells], ways = new Map();
    const done = [];
    for (const cells of line) {
      const k = this.key(cells);
      if (!this.left(cells)) { done.push(k); ways.set(k, 0); continue; }
      for (let way = 0; way < 4; way++) {
        const waves = this.look(way, cells);
        if (!waves.length) continue;
        const to = this.key(waves.end);
        if (!from.has(to)) from.set(to, []);
        from.get(to).push(k);
        if (!seen.has(to)) { seen.add(to); line.push(waves.end); }
      }
    }
    for (const k of done) for (const before of from.get(k) || []) if (!ways.has(before)) { ways.set(before, ways.get(k) + 1); done.push(before); }
    return ways;
  }
  toGo(cells = this.cells) { return this.ways.get(this.key(cells)) ?? -1; }
  bestWay() {
    for (let way = 0; way < 4; way++) if (this.toGo() > 0 && this.toGo(this.look(way).end) === this.toGo() - 1) return way;
    return -1;
  }
}

function slide(now, way) {
  const out = new Map(), [sx, sy] = STEP[way], across = sx !== 0, forward = sx + sy > 0;
  for (let lane = 0; lane < (across ? H : W); lane++) {
    const length = across ? W : H;
    let free = -1;                               // the furthest cell a piece could still slide to
    for (let n = 0; n < length; n++) {
      const along = forward ? length - 1 - n : n, at = across ? lane * W + along : along * W + lane;
      if (now[at] === SAND) { free = -1; continue; }
      if (free < 0) free = at;
      if (now[at] === OPEN) continue;
      if (at !== free) { out.set(at, free); now[free] = now[at]; now[at] = OPEN; }
      free -= sy * W + sx;
    }
  }
  return out;
}

function lines(now) {
  const hit = new Set();
  for (let i = 0; i < CELLS; i++) if (now[i] < OPEN) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const by = dy * W + dx;
    if (i % W + 2 * dx < W && Math.floor(i / W) + 2 * dy < H && now[i + by] === now[i] && now[i + 2 * by] === now[i]) for (let n = 0; n < 3; n++) hit.add(i + n * by);
  }
  return [...hit].sort((a, b) => a - b);
}

// ---- why a tide lost the pool: proven beforehand by tools/pools.cpp, put into words as in game/why.gd ----

const KINDS = [["starfish", "starfish"], ["scallop", "scallops"], ["seaweed", "seaweeds"], ["urchin", "urchins"], ["sand dollar", "sand dollars"], ["spiral shell", "spiral shells"]];
const NUMBERS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const count = (cells, kind) => cells.filter(c => c === kind).length;

function because([what, which], was, now) {
  const kinds = [...which].map(Number), name = (k, n) => KINDS[k][n === 1 ? 0 : 1];
  const and = list => { const all = list.map(k => name(k, 2)); return all.length < 2 ? all[0] : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`; };
  if (what === "few") {
    if (kinds.length > 1) return `That tide left too few ${and(kinds)} behind. It takes three in a line, so they can never wash away.`;
    const left = count(now, kinds[0]), gone = count(was, kinds[0]) - left;
    return `That tide washed away ${NUMBERS[gone]} ${name(kinds[0], gone)} and left ${NUMBERS[left]} behind. It takes three in a line, so ${left === 1 ? "that one" : "those two"} can never go.`;
  }
  if (what === "stay" || (what === "clash" && kinds.length > 2)) return `After that tide the ${and(kinds)} can’t all go. Some will always be left behind.`;
  if (what === "clash") return `After that tide you can clear the ${name(kinds[0], 2)} or the ${name(kinds[1], 2)}, but never both.`;
  if (what === "far") return `That tide parted the ${and(kinds)} for good. They can never line up again.`;
  if (what === "lean") {
    const gone = KINDS.map((_, k) => k).filter(k => was.includes(k) && !now.includes(k));
    return `The ${and(gone)} that washed away were what stopped the ${and(kinds)} in the right places. Without them, ${kinds.length === 1 && count(now, kinds[0]) === 3 ? "the three" : "they"} can’t line up.`;
  }
  if (kinds.length > 1) return `That tide parted the ${and(kinds)} for good. ${kinds.length === 2 ? "Neither kind" : "None of them"} can line up again.`;
  return `That tide parted the ${and(kinds)} for good. Two of them can still meet, but never all three.`;
}

if (typeof module !== "undefined") module.exports = { Pool, because, SAND, OPEN };

// ---- the page ----

if (typeof document !== "undefined") (() => {
  const $ = id => document.getElementById(id);
  const hero = $("hero"), board = $("board"), done = $("done"), seal = $("seal"), DATA = JSON.parse($("levels").textContent), LEVELS = DATA.levels;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const CELL = 96, PAD = 24, PULL = 30, LAG = 0.012, LAND = 0.10, CLEAR = 0.34, LEAN = 13, PEEK = 26, GO = 92;   // as in the game
  const LOOK = 2.4, DRIFT = 3.6;
  const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const centre = c => [(c % W + 0.5) * CELL, (Math.floor(c / W) + 0.5) * CELL];
  const far = (a, b) => Math.abs(b - a) / (Math.abs(b - a) >= W ? W : 1);

  let pool, which = 0, tides = 0, helped = false, losses = 0, emptied = new Set();
  let shown = [];                      // the pieces as drawn, which run behind the rules while a tide is acted out
  let steps = [], step = null, time = 0, way = -1, ahead = null, sure = 0;
  let lost = null, drift = null;       // the pieces a lost pool is about and how long they've been ringed; then the way back
  let hint = -1, clock = 0, dirty = true, over = false, s = 1, sharp = 1;

  // ---- water ----

  const sea = (() => {
    const canvas = $("sea"), gl = canvas.getContext("webgl", { alpha: false, antialias: false });
    if (!gl || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision) return null;
    const program = id => {
      const p = gl.createProgram(), noise = $("noise").textContent;
      for (const [kind, text] of [[gl.VERTEX_SHADER, $("vertex").textContent], [gl.FRAGMENT_SHADER, noise + $(id).textContent]]) {
        const sh = gl.createShader(kind);
        gl.shaderSource(sh, text.trim()); gl.compileShader(sh); gl.attachShader(p, sh);
      }
      gl.bindAttribLocation(p, 0, "place");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(id, gl.getProgramInfoLog(p)); return null; }
      const at = {};
      for (const n of ["size", "clock", "board", "sand", "ground", "light", "flip"]) at[n] = gl.getUniformLocation(p, n);
      return { p, at };
    };
    const ground = program("ground"), light = program("light"), whole = program("whole");
    if (!ground || !light || !whole) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const texture = unit => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    texture(0);
    const target = unit => ({ unit, t: texture(unit), f: gl.createFramebuffer(), w: 0, h: 0 });
    const onGround = target(1), onLight = target(2);
    let size = [1, 1], place = [0, 0, 1, 1], stale = true;
    const paint = (program, to, t = 0) => {
      gl.useProgram(program.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null);
      gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
      gl.uniform2f(program.at.size, ...size); gl.uniform1f(program.at.clock, t); gl.uniform4f(program.at.board, ...place);
      gl.uniform1i(program.at.sand, 0); gl.uniform1i(program.at.ground, 1); gl.uniform1i(program.at.light, 2);
      gl.uniform1f(program.at.flip, to ? 0 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const resize = (to, w, h) => {
      to.w = Math.max(1, Math.round(w)); to.h = Math.max(1, Math.round(h));
      gl.activeTexture(gl.TEXTURE0 + to.unit); gl.bindTexture(gl.TEXTURE_2D, to.t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, to.w, to.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.t, 0);
    };
    return {
      shape(w, h, where) {
        size = [w, h]; place = where;
        resize(onGround, Math.min(canvas.width, 2048), canvas.height * Math.min(1, 2048 / canvas.width)); resize(onLight, w / 4, h / 4);
        stale = true;
      },
      sand(cells) {      // dry along the water, heaped up behind
        const map = new Uint8Array(CELLS);
        for (let i = 0; i < CELLS; i++) {
          let shore = false;
          for (let d = 0; d < 9; d++) { const x = i % W + d % 3 - 1, y = Math.floor(i / W) + Math.floor(d / 3) - 1; if (x >= 0 && y >= 0 && x < W && y < H && cells[y * W + x] !== SAND) shore = true; }
          map[i] = cells[i] !== SAND ? 0 : shore ? 128 : 255;
        }
        gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, W, H, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, map);
      },
      draw(t) {
        if (stale) { paint(ground, onGround); stale = false; }
        paint(light, onLight, t);
        paint(whole, null);
      },
    };
  })();

  // ---- sizes ----

  const things = $("things");
  function measure() {
    const box = hero.getBoundingClientRect(), b = board.getBoundingClientRect();
    s = b.width / (W * CELL);
    sharp = Math.min(devicePixelRatio || 1, 2);
    things.width = Math.round((W * CELL + 2 * PAD) * s * sharp); things.height = Math.round((H * CELL + 2 * PAD) * s * sharp);
    if (sea) {
      const canvas = $("sea"), k = Math.min(sharp, Math.max(1, Math.sqrt(3.5e6 / (box.width * box.height))));
      canvas.width = Math.round(box.width * k); canvas.height = Math.round(box.height * k);
      sea.shape(box.width / s, box.height / s, [(b.left - box.left) / s, (b.top - box.top) / s, W * CELL, H * CELL]);
      sea.draw(3 + clock * 0.5);
    }
    dirty = true;
  }

  // ---- playing ----

  const still = () => !step && !steps.length && !drift && !lost;
  const say = words => { $("say").textContent = words; $("say").classList.toggle("long", words.length > 84); };

  function start(i) {
    which = i; tides = 0; helped = false; losses = 0; over = false; lost = drift = step = null; steps = []; way = -1; ahead = null; time = 0;
    pool = new Pool(LEVELS[i].pool);
    shown = [...pool.cells];
    done.hidden = true; seal.className = "";
    $("title").textContent = `Level ${LEVELS[i].number}: ${LEVELS[i].name}`;
    $("fewest").textContent = `fewest possible ${LEVELS[i].best}`;
    sea?.sand(pool.cells);
    sea?.draw(3 + clock * 0.5);
    hint = i ? -1 : pool.bestWay();
    say(i ? LEVELS[i].say : `Try it: swipe ${NAMES[hint]} on the pool.`);
    refresh();
  }

  function run(to) {
    if (over || !still()) return;
    const was = pool.cells, waves = pool.run(to);
    if (!waves.length) { say(`Nothing can slide ${NAMES[to]} from here.`); hint = -1; dirty = true; return; }
    board.classList.add("playing");
    tides++; hint = -1; ahead = null; way = to;
    waves.forEach((w, n) => {
      const most = Math.max(...[...w.slides].map(([a, b]) => far(a, b)));
      steps.push({ slides: w.slides, time: Math.sqrt(2 * most / PULL) + LAG * w.slides.size + LAND });
      if (w.cleared.length) steps.push({ cells: w.cleared, depth: n, time: CLEAR });
    });
    steps.at(-1).last = true;
    $("told").textContent = "";
    if (pool.toGo() < 0) steps.lost = LEVELS[which].whys[`${pool.key(was)} ${to}`];
    say(which === 0 && pool.toGo() > 0 && tides < 3 ? ["", "Three in a line wash away. Hold a swipe before you let go, and you’ll see where it all lands.", "Empty the pool to win."][tides] : "");
    refresh();
  }

  function rested() {
    way = -1;
    if (pool.won()) return win();
    if (pool.toGo() < 0) {
      const why = steps.lost, was = pool.history.at(-1);
      lost = { kinds: why ? [...why[1]].map(Number) : [], time: 0 };
      losses++; helped = true;
      say(why ? because(why, was, pool.cells) : "It can’t be won from here.");
      bell(262, 0.5);
    } else tell();
    refresh();
  }

  function carryBack() {       // what washed away returns where it went, and every piece slides the way it came
    const before = pool.history.at(-1), after = pool.cells, to = [0, 1, 2, 3].find(d => pool.key(pool.look(d, before).end) === pool.key(after));
    let ends = new Map(before.flatMap((c, i) => c < OPEN ? [[i, i]] : []));
    const back = [];
    for (const wave of pool.look(to, before)) {
      ends = new Map([...ends].map(([at, from]) => [wave.slides.get(at) ?? at, from]));
      for (const c of wave.cleared) { back.push({ kind: before[ends.get(c)], at: ends.get(c), end: c, gone: true }); ends.delete(c); }
    }
    for (const [at, from] of ends) back.unshift({ kind: before[from], at: from, end: at });
    drift = { back, kinds: lost.kinds, by: 0 };
    lost = null;
    pool.undo(); tides--;
    refresh();
  }
  function drifted() {
    drift = null;
    shown = [...pool.cells];
    if (losses % 3 === 0) say("Not that way either. Show me points out the next tide, if you want it.");
    tell();
    refresh();
  }
  const hurry = () => { if (lost) carryBack(); else if (drift) drift.by = 1; };

  function undo() {
    if (over || !still() || !pool.undo()) return;
    tides--; helped = true; shown = [...pool.cells]; hint = -1; say(""); bell(392, 0.4); tell(); refresh();
  }
  function showMe() {
    if (over || !still()) return;
    helped = true; hint = pool.bestWay(); say(`Run the tide ${NAMES[hint]}.`); refresh();
  }

  function refresh() {
    dirty = true;
    $("count").textContent = tides;
    $("word").textContent = tides === 1 ? "tide" : "tides";
    $("undo").disabled = !pool.history.length || over || !still();
    $("show").disabled = over || !still();
    $("show").classList.toggle("glow", !over && still() && losses > 0 && losses % 3 === 0 && hint < 0);
  }

  // for anyone who can't see the picture: what is where, row by row
  function tell() {
    const rows = Array.from({ length: H }, (_, y) => pool.cells.slice(y * W, y * W + W)).flatMap((row, y) =>
      row.every(c => c === SAND) ? [] : [`Row ${y + 1}: ${row.map(c => c === SAND ? "sand" : c === OPEN ? "water" : KINDS[c][0]).join(", ")}.`]);
    $("told").textContent = `${pool.left()} pieces left. ${rows.join(" ")}`;
  }

  function win() {
    over = true;
    emptied.add(which);
    board.classList.remove("playing");
    const gold = !helped && tides === LEVELS[which].best, last = which === LEVELS.length - 1, n = emptied.size;
    $("score").textContent = gold ? `${tides} tides, the fewest possible.` : tides === LEVELS[which].best ? `${tides} tides. Do it without help for a gold seal.` : `${tides} tides. It can be done in ${LEVELS[which].best}.`;
    $("next-words").textContent = LEVELS[which].won;
    $("on").textContent = last ? "Start again at level 1" : LEVELS[which + 1].go;
    done.classList.toggle("last", last);
    $("tally").textContent = `You’ve emptied ${n === 1 ? "one pool" : `${NUMBERS[n]} pools`}. There are ${DATA.total - n} to go, and a new one tomorrow.`;
    document.querySelectorAll("[data-pin]").forEach(e => e.classList.toggle("emptied", emptied.has(+e.dataset.pin)));
    refresh();
    [523, 659, 784].forEach((p, i) => setTimeout(() => bell(p, 0.8), i * 160));
    const now = which, card = () => { if (over && which === now) { done.hidden = false; $("praise").focus({ preventScroll: true }); } };
    if (gold) { seal.className = "press"; setTimeout(() => { if (over && which === now) { card(); seal.style.setProperty("--lift", `${board.clientHeight * 0.06 - done.offsetHeight / 2 + 50}px`); seal.className = "press away"; } }, 1500); } else setTimeout(card, 500);
  }

  // ---- fingers, mice and keys ----

  let pressed = null;
  const reach = (x, y) => Math.max(Math.abs(x), Math.abs(y)) / Math.max(s, 0.55), towards = (x, y) => Math.abs(x) > Math.abs(y) ? (x > 0 ? RIGHT : LEFT) : y > 0 ? DOWN : UP;
  function preview(to, how) {
    sure = how;
    if (to !== way || !ahead) { way = to; const waves = to < 0 ? [] : pool.look(to); ahead = waves[0] || null; }
    dirty = true;
  }
  board.addEventListener("pointerdown", e => {
    if (e.button || e.target.closest("button,a,.done")) return;
    if (!still()) { hurry(); return; }
    if (over) return;
    pressed = { id: e.pointerId, x: e.clientX, y: e.clientY };
    board.setPointerCapture(e.pointerId);
  });
  board.addEventListener("pointermove", e => {
    if (pressed?.id !== e.pointerId || !still()) return;
    const x = e.clientX - pressed.x, y = e.clientY - pressed.y;
    if (reach(x, y) < PEEK) preview(-1, 0); else preview(towards(x, y), clamp((reach(x, y) - PEEK) / (GO - PEEK)));
  });
  const release = e => {
    if (pressed?.id !== e.pointerId) return;
    const x = e.clientX - pressed.x, y = e.clientY - pressed.y;
    pressed = null;
    preview(-1, 0);
    if (e.type === "pointerup" && reach(x, y) >= GO) run(towards(x, y));
  };
  board.addEventListener("pointerup", release);
  board.addEventListener("pointercancel", release);
  board.addEventListener("dragstart", e => e.preventDefault());
  board.addEventListener("keydown", e => {
    const to = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].indexOf(e.key);
    if (to < 0 || over || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (still()) run(to); else if (!e.repeat) hurry();
  });
  document.querySelectorAll("[data-way]").forEach(b => {
    const to = +b.dataset.way;
    b.onclick = () => still() ? run(to) : hurry();
    b.onpointerenter = e => { if (e.pointerType === "mouse" && still() && !over) preview(to, 1); };
    b.onpointerleave = e => { if (e.pointerType === "mouse" && still()) preview(-1, 0); };
  });
  $("undo").onclick = undo;
  $("show").onclick = showMe;
  $("restart").onclick = () => start(which);
  $("on").onclick = () => {
    start(which === LEVELS.length - 1 ? 0 : which + 1);
    board.classList.add("playing");
    board.focus({ preventScroll: true });
    $("play").scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
  };

  // ---- moving ----

  function advance(dt) {
    clock += dt;
    if (lost) { dirty = true; if ((lost.time += dt) > LOOK) carryBack(); return; }
    if (drift) { dirty = true; if ((drift.by += dt / DRIFT) >= 1) drifted(); return; }
    if (!step && !steps.length) return;
    dirty = true;
    time += dt;
    while (!step || time >= step.time) {
      if (step) {
        time -= step.time;
        if (step.cells) for (const c of step.cells) shown[c] = OPEN;
        else { const was = [...shown]; for (const a of step.slides.keys()) shown[a] = OPEN; for (const [a, b] of step.slides) shown[b] = was[a]; }
        const last = step.last;
        step = null;
        if (last) { time = 0; rested(); steps = []; return; }
      }
      step = steps.shift();
      if (step.cells) bell([523, 659, 784, 1047][Math.min(3, step.depth)], 0.9);
    }
  }

  // ---- drawing ----

  const art = new Image();
  const g = things.getContext("2d");
  function piece(kind, x, y, w, h = w, a = 1) { g.globalAlpha = a; g.drawImage(art, kind * 192, 0, 192, 192, x - w / 2, y - h / 2, w, h); g.globalAlpha = 1; }
  function ring(x, y, r, wide, paint) { g.strokeStyle = paint; g.lineWidth = wide; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
  function coral(x, y) { const beat = 0.5 + 0.5 * Math.sin(clock * 4); ring(x, y, CELL * (0.47 + 0.03 * beat), 6, `rgba(255,133,102,${0.7 + 0.3 * beat})`); }

  function draw() {
    const k = s * sharp;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, things.width, things.height);
    g.setTransform(k, 0, 0, k, PAD * k, PAD * k);
    if (!sea) plain();
    if (drift) {
      const u = smooth(0.12, 1, drift.by);
      for (const p of drift.back) {
        const [ax, ay] = centre(p.end), [bx, by] = centre(p.at), x = mix(ax, bx, u), y = mix(ay, by, u);
        piece(p.kind, x, y, CELL * 0.98, CELL * 0.98, p.gone ? smooth(0, 0.35, drift.by) : 1);
        if (drift.kinds.includes(p.kind) && !p.gone) coral(x, y);
      }
      return;
    }
    for (const c of ahead?.cleared || []) {
      const [x, y] = centre(c), r = CELL * (0.7 + 0.05 * Math.sin(clock * 5)), light = g.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, "rgba(255,237,158,1)"); light.addColorStop(0.45, "rgba(255,237,158,.45)"); light.addColorStop(1, "rgba(255,237,158,0)");
      g.fillStyle = light; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    let turn = 0;
    const u = step ? clamp(time / step.time) : 0;
    for (let i = 0; i < CELLS; i++) {
      if (shown[i] >= OPEN) continue;
      let [x, y] = centre(i), w = 1, h = 1, a = 1;
      if (step?.slides?.has(i)) {
        const to = step.slides.get(i), d = far(i, to), t = Math.max(0, time - LAG * turn++), [ex, ey] = centre(to), go = Math.min(1, 0.5 * PULL * t * t / d), since = t - Math.sqrt(2 * d / PULL);
        x = mix(x, ex, go); y = mix(y, ey, go);
        if (since > 0) { const q = 0.1 * Math.sin(Math.PI * clamp(since / LAND)); if (STEP[way][0]) { w -= q; h += q; } else { w += q; h -= q; } }
      } else if (step?.cells?.includes(i)) {
        w = h = 1 + 0.18 * Math.sin(Math.PI * Math.min(1, u * 1.6)) - 0.75 * smooth(0.35, 1, u);
        a = 1 - smooth(0.45, 1, u);
      } else if (ahead?.slides.has(i)) { x += STEP[way][0] * LEAN * sure; y += STEP[way][1] * LEAN * sure; a = 0.28; }
      piece(shown[i], x, y, CELL * 0.98 * w, CELL * 0.98 * h, a);
      if (lost?.kinds.includes(shown[i])) coral(x, y);
    }
    if (ahead) for (const [a, b] of ahead.slides) { const [x, y] = centre(b); ring(x, y, CELL * 0.46, 3, "rgba(224,255,247,.75)"); piece(shown[a], x, y, CELL * 0.86); }
    if (step?.cells) for (const c of step.cells) for (let n = 0; n < 5; n++) {
      const [x, y] = centre(c), a = n * Math.PI * 0.4 + c * 1.7, r = CELL * (0.15 + 0.42 * u);
      g.fillStyle = `rgba(224,255,247,${0.8 * (1 - u)})`; g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 5 * (1 - u), 0, 7); g.fill();
    }
    if (hint >= 0 && still() && way < 0) {
      const t = calm.matches ? 0.7 : clock * 0.6 % 1, [dx, dy] = STEP[hint], x0 = W * CELL / 2, y0 = H * CELL / 2, go = CELL * mix(-1.3, 1.3, smooth(0.15, 0.75, t)), a = 0.9 * smooth(0, 0.15, t) * smooth(1, 0.8, t);
      const x = x0 + dx * go, y = y0 + dy * go;
      g.lineCap = "round"; g.lineWidth = 14; g.strokeStyle = `rgba(255,255,255,${0.35 * a})`; g.beginPath(); g.moveTo(x0 - dx * CELL * 1.3, y0 - dy * CELL * 1.3); g.lineTo(x, y); g.stroke();
      g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.arc(x, y, 24, 0, 7); g.fill(); ring(x, y, 33, 3, `rgba(255,255,255,${a})`);
    }
  }
  function plain() {     // for a browser without WebGL
    g.fillStyle = "#0a4468"; g.fillRect(-12, -12, W * CELL + 24, H * CELL + 24); g.fillStyle = "#dcb981";
    pool.cells.forEach((c, i) => { if (c === SAND) g.fillRect(i % W * CELL - 0.5, Math.floor(i / W) * CELL - 0.5, CELL + 1, CELL + 1); });
  }

  // ---- bells, only if asked for ----

  let audio = null;
  $("sound").onclick = e => {
    const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
    e.currentTarget.setAttribute("aria-pressed", on);
    if (on) { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); bell(523, 1); }
  };
  function bell(pitch, loud) {
    if (!audio || $("sound").getAttribute("aria-pressed") !== "true") return;
    const now = audio.currentTime;
    for (const [of, level, ring] of [[1, 0.2, 3.2], [2.01, 0.07, 2], [2.76, 0.04, 1.2], [5.4, 0.012, 0.5]]) {
      const o = audio.createOscillator(), v = audio.createGain();
      o.frequency.value = pitch * of;
      v.gain.setValueAtTime(0, now); v.gain.linearRampToValueAtTime(level * loud, now + 0.006); v.gain.exponentialRampToValueAtTime(1e-4, now + ring);
      o.connect(v).connect(audio.destination); o.start(now); o.stop(now + ring);
    }
  }

  // ---- off we go ----

  let seen = true, last = 0, lit = 0;
  art.onload = () => {
    measure();
    start(0);
    tell();
    hero.classList.add("ready");
    let size = "";
    new ResizeObserver(() => { const b = board.getBoundingClientRect(), now = [hero.clientWidth, hero.clientHeight, b.width, b.top - hero.getBoundingClientRect().top].map(Math.round).join(); if (now !== size) { size = now; measure(); } }).observe(hero);
    // off the screen, the water rests and a finger on the pool scrolls the page again
    new IntersectionObserver(e => { seen = e[0].isIntersecting; if (!seen) board.classList.remove("playing"); }).observe(board);
    const frame = t => {
      const dt = Math.min(0.05, (t - last) / 1000 || 0);
      last = t;
      if (seen) {
        advance(dt);
        if (sea && !calm.matches && t - lit > 66) { lit = t; sea.draw(3 + clock * 0.5); }     // 15 times a second, as in the game
        if (dirty || hint >= 0 || ahead) { dirty = false; draw(); }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  art.src = "img/pieces.webp";

  // the small bar with the button shows only while neither the big ones nor the pool does
  const bar = $("bar"), showing = new Set();
  if (bar) {
    const eye = new IntersectionObserver(list => { list.forEach(e => e.isIntersecting ? showing.add(e.target) : showing.delete(e.target)); bar.classList.toggle("up", !showing.size); });
    document.querySelectorAll("[data-buy], #board").forEach(e => eye.observe(e));
  }
})();
