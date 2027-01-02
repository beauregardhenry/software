// The playable mountain at the top of the page: the game's own rules (game/climb_model.gd), look (mountain_view.gd, tag.gd,
// strip.gd, tally.gd) and snow (snow.gdshader, in index.html). Nothing is stored and nothing is sent.
"use strict";

// ---- rules: everything that mountains 1 to 11 have ----

const WIDTH = 5, KINDS = "icw";
const NONE = 0, SNOW = 1, ITEM = 2, SHRINE = 3, GATE = 4;

/** One place on the mountain, from a word such as Si2c1+w=7: a shrine that asks for two incense and a cairn, gives a wildflower
 *  and earns 7. K is a shrine that keeps what it is shown, G a gate, _ bare snow and . no place. */
function read(word) {
  const p = { type: NONE, kind: 0, want: [0, 0, 0], keeps: false, gives: -1, merit: 0 };
  if (word === ".") return p;
  if (word === "_") p.type = SNOW;
  else if (KINDS.includes(word)) { p.type = ITEM; p.kind = KINDS.indexOf(word); }
  else {
    const [, what, asks, gives, merit] = word.match(/^([SKG])((?:[icw]\d+)+)(?:\+([icw]))?(?:=(\d+))?$/);
    p.type = what === "G" ? GATE : SHRINE;
    p.keeps = what === "K";
    for (const [, k, n] of asks.matchAll(/([icw])(\d+)/g)) p.want[KINDS.indexOf(k)] = +n;
    if (gives) p.gives = KINDS.indexOf(gives);
    p.merit = +(merit || 0);
  }
  return p;
}

const enough = (has, want) => want.every((n, k) => has[k] >= n);

class Mountain {
  constructor({ rows, goal, gold = 0 }) {
    this.rows = rows.map(line => line.split(" ").map(read));      // the lowest first
    this.goal = goal;                                             // so many devotions, or so much merit
    this.gold = gold;                                             // the merit that earns the gold seal; none on the first ten
    this.path = [];                                               // the column stepped on in each row
  }
  at(row, col) { return this.rows[row][col]; }
  on(row) { return this.rows[row][this.path[row]]; }
  atSummit() { return this.path.length === this.rows.length; }
  /** Whether a trail leads from the last step to this column of the next row, gate or no gate. */
  near(col) {
    return !this.atSummit() && col >= 0 && col < WIDTH && this.at(this.path.length, col).type !== NONE
      && (!this.path.length || Math.abs(col - this.path.at(-1)) <= 1);
  }
  shut(col) { const p = this.at(this.path.length, col); return p.type === GATE && !enough(this.behind(), p.want); }
  step(col) { if (!this.near(col) || this.shut(col)) return false; this.path.push(col); return true; }
  /** How many of each kind have been passed on the way up. */
  behind() { const has = [0, 0, 0]; this.path.forEach((c, r) => { const p = this.at(r, c); if (p.type === ITEM) has[p.kind]++; }); return has; }
  /** What the shrine in this row still asks for, where no shrine keeps or gives anything. */
  owed(row) {
    const n = [...this.on(row).want];
    for (let r = row + 1; r < this.path.length; r++) { const p = this.on(r); if (p.type === ITEM) n[p.kind] = Math.max(0, n[p.kind] - 1); }
    return n;
  }
  devotions() { return this.path.filter((c, r) => this.at(r, c).type === SHRINE).length; }
  /** The way home from the last step. For each row: what has been passed on arriving there (had) and on leaving (has), and
   *  whether its shrine lights and the merit that earns. */
  walkHome() {
    const said = [], has = [0, 0, 0];
    for (let r = this.path.length - 1; r >= 0; r--) {
      const p = this.on(r), had = [...has];
      if (p.type === ITEM) has[p.kind]++;
      const lit = p.type === SHRINE && enough(has, p.want);
      if (lit) for (let k = 0; k < 3; k++) has[k] += (p.gives === k ? 1 : 0) - (p.keeps ? p.want[k] : 0);
      said[r] = { had, has: [...has], lit, merit: lit ? p.merit : 0 };
    }
    return said;
  }
  merit() { return this.walkHome().reduce((sum, s) => sum + s.merit, 0); }
  kept() { return this.walkHome().filter(s => s.lit).length; }
  won() {
    if (!this.atSummit()) return false;
    return this.gold ? this.merit() >= this.goal : this.devotions() >= this.goal && this.kept() === this.devotions();
  }
}

if (typeof module !== "undefined") module.exports = { Mountain, read };

// ---- the page ----

if (typeof document !== "undefined") (() => {
  const $ = id => document.getElementById(id);
  const DATA = JSON.parse($("mountains").textContent), ALL = DATA.mountains;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const view = $("view"), slope = $("slope"), ground = $("ground"), things = $("things"), strip = $("strip"), tally = $("tally");

  // the feel of the game: sizes in its own units (mountain_view.gd), times in seconds (main.gd)
  const VIEW = 696, LEFT = 12;          // how much of the mountain's width is in the picture, and where that begins
  const ACROSS = 134, UP = 150, FADE = 0.34;
  const STEP = 0.34, DOWN = 0.44, LIGHT = 0.4, PAUSE = 0.55, DARK_PAUSE = 1.5, EVENING = 1.5;
  const WHERE_UP = 0.66, WHERE_DOWN = 0.46;
  const INK = "#26121a", GOLD = "#ffb833", FONT = 'ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold",Nunito,system-ui,sans-serif';
  const PAPER = "#fff7e0", ROSE = "#ffd6c4", BLUE = "#c2d9ff", YELLOW = "#ffe08f", KEPT = "#ffb829", BROKEN = "#807a9e";
  // img/pieces.webp
  const INCENSE = 0, FLOWER = 3, BROWNS = 4, BLUES = 6, GOLDS = 8, GATES = 10, BARRED = 11, WALKER = 12, MOUND = 13, BUSH = 14, GRASS = 15;
  const CELL = [130, 140], STAND = [65, 106], SHEET = [222, 239];

  const mix = (a, b, u) => a + (b - a) * u, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = u => 0.5 - 0.5 * Math.cos(Math.PI * clamp(u));
  const ONES = [n => n === 1 ? "1 bowl of incense" : `${n} bowls of incense`, n => n === 1 ? "1 cairn" : `${n} cairns`, n => n === 1 ? "1 wildflower" : `${n} wildflowers`];
  const list = words => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  const count = (has, which = () => true) => list(has.flatMap((n, k) => n && which(k) ? [ONES[k](n)] : []));

  let m, which = 0, state = "climb", acts = [], pace = 1;      // climb, walk (the way home) or home
  let walker = [0, 0], dusk = 0, said = [], homeRow = -1, glow = [], open = new Set(), marks = [], hint = -1, swing = 0, echo = -1, dead = false, settled = 0;
  let s = 1, sharp = 1, k = 1, tall = 600, clock = 0, dirty = true, playing = false;
  const won = new Set();

  const place = (r, c) => [360 + (c - 2) * ACROSS + ((r * 7 + c * 13) % 5 - 2) * 5, -(r + 1) * UP + ((r * 3 + c * 5) % 5 - 2) * 6];
  const beside = r => { const [x, y] = place(r, m.path[r]); return [x - 50, y + 16]; };
  const FOOT = [360, 30], LOW = 128;                            // the lowest line in the picture
  const summit = () => [360, -(m.rows.length + 1) * UP - 20], top = () => summit()[1] - 190;
  const here = () => m.atSummit() ? [summit()[0] - 104, summit()[1] + 34] : m.path.length ? beside(m.path.length - 1) : FOOT;
  const made = () => m.devotions();

  // ---- finding a way, for Show me and for the first mountain ----

  function wayOn(from) {       // the next step of a way that keeps every devotion, or -1
    const t = new Mountain(from.level), ways = [];
    t.path = [...from.path];
    const go = () => {
      if (t.atSummit()) return t.won();
      for (const c of [2, 1, 3, 0, 4]) if (t.step(c)) { if (go()) { ways.unshift(c); return true; } t.path.pop(); }
      return false;
    };
    return go() ? ways[0] ?? 0 : -1;
  }

  // ---- what there is to say ----

  const say = words => { $("say").textContent = words; };
  function describe(r, c) {
    const p = m.at(r, c), asks = count(p.want);
    if (p.type === SNOW) return "Bare snow.";
    if (p.type === ITEM) return ["A bowl of incense.", "A cairn.", "A wildflower."][p.kind];
    if (p.type === GATE) return `A gate. It opens once ${asks} ${p.want.reduce((a, b) => a + b) === 1 ? "is" : "are"} behind you.`;
    return `A ${p.keeps ? "blue " : p.gives >= 0 ? "gold " : ""}shrine. It asks for ${asks}${p.keeps ? " and keeps it" : ""}${p.gives >= 0 ? `, and leaves ${ONES[p.gives](1)} for the shrines below` : ""}.${p.merit ? ` It earns ${p.merit} merit.` : ""}`;
  }
  const COLUMNS = ["far left", "left", "middle", "right", "far right"];
  // for anyone who can't see the picture: where you are, and what is behind you and still owed
  function tell() {
    const r = m.path.length, now = r ? `Step ${r} of ${m.rows.length}. ${describe(r - 1, m.path.at(-1))}` : `At the foot of a mountain of ${m.rows.length} steps.`;
    const owed = m.level.counts ? m.path.flatMap((c, i) => m.at(i, c).type === SHRINE && m.owed(i).some(n => n) ? [count(m.owed(i))] : []) : [];
    $("told").textContent = `${now} Behind you: ${count(m.behind()) || "nothing yet"}.${owed.length ? ` Still owed: ${owed.join("; ")}.` : ""}`;
  }

  function refresh() {
    dirty = true;
    const end = m.atSummit(), climbing = state === "climb", enoughMade = m.gold || made() >= m.goal;
    look();
    $("back").disabled = state === "walk" || !m.path.length;
    $("restart").disabled = state === "walk" || !m.path.length;
    $("show").hidden = !m.level.help;
    $("show").disabled = !climbing || end;
    $("walk").disabled = state === "home" || climbing && !(end && enoughMade);
    $("walk").textContent = state === "walk" ? "Hurry" : "Walk home";
    $("back").classList.toggle("glow", climbing && dead);
    $("walk").classList.toggle("glow", climbing && end && enoughMade && !dead);
    if (state === "climb") $("goal").textContent = m.gold ? `${m.goal} merit to win, ${m.gold} for gold` : `Devotions made: ${made()} of ${m.goal}`;
    for (const b of slope.querySelectorAll(".spot")) {
      const r = +b.dataset.row, c = +b.dataset.col, near = climbing && r === m.path.length && m.near(c), on = m.path[r] === c;
      b.tabIndex = near ? 0 : -1;
      b.classList.toggle("near", near && !m.shut(c));
      b.classList.toggle("again", on && (state === "home" || climbing && end));
      b.setAttribute("aria-label", `Step ${r + 1}, ${COLUMNS[c]}. ${describe(r, c)}${near ? m.shut(c) ? " Shut." : " You can step here." : on ? " You passed it." : ""}`);
    }
  }
  /** Which places can still be reached, gates aside. */
  function look() {
    open = new Set();
    let from = m.path.length ? [m.path.at(-1)] : [0, 1, 2, 3, 4];
    for (let r = m.path.length; r < m.rows.length; r++) {
      from = [0, 1, 2, 3, 4].filter(c => m.at(r, c).type !== NONE && from.some(f => Math.abs(f - c) <= 1));
      for (const c of from) open.add(r * 5 + c);
    }
  }

  // ---- the climb ----

  function start(i) {
    which = i;
    m = new Mountain(ALL[i]);
    m.level = ALL[i];
    state = "climb"; acts = []; pace = 1; said = []; homeRow = -1; glow = []; marks = []; hint = -1; swing = 0; echo = -1; dead = false; dusk = 0;
    walker = [...FOOT];
    $("done").hidden = true;
    $("title").textContent = `Mountain ${m.level.number}`;
    document.querySelectorAll("[data-pin]").forEach(b => b.setAttribute("aria-current", +b.dataset.pin === i));
    slope.querySelectorAll(".spot").forEach(b => b.remove());
    m.rows.forEach((row, r) => row.forEach((p, c) => {
      if (p.type === NONE) return;
      const b = document.createElement("button"), [x, y] = place(r, c);
      b.type = "button"; b.className = "spot"; b.dataset.row = r; b.dataset.col = c;
      b.style.setProperty("--x", x - LEFT); b.style.setProperty("--y", y + 4 - top());
      b.onclick = () => tap(r, c);
      $("all").append(b);
    }));
    $("all").style.setProperty("--tall", LOW - top());
    camera(aim(FOOT[1], WHERE_UP));
    if (m.level.arrows) hint = wayOn(m);
    speak(); refresh(); tell();
  }

  function speak() {
    const steps = m.level.say, n = m.path.length;
    say(m.atSummit() ? made() < m.goal && !m.gold ? `The summit, with ${made()} ${made() === 1 ? "devotion" : "devotions"}. This mountain asks for ${m.goal}, so step back and find more.` : m.level.summit : steps[n] ?? "");
  }

  function tap(r, c) {
    begin();
    if (state === "walk") { pace = 4; return; }
    if (state === "home" && performance.now() < settled) return;
    const again = m.path[r] === c && (state === "home" || m.atSummit());
    if (again) return returnTo(r + 1);
    if (state === "home") return say(describe(r, c));
    finish();
    if (r !== m.path.length || !m.near(c)) return say(describe(r, c));
    if (m.shut(c)) return say(`This gate opens once ${count(m.at(r, c).want)} are behind you. So far you have ${count(m.behind(), k => m.at(r, c).want[k]) || "none"}.`);
    m.step(c);
    marks = []; hint = -1; dead = false;
    speak();
    if (m.level.arrows) {
      const on = m.atSummit() ? m.won() ? 0 : -1 : wayOn(m);
      if (on < 0) lost();
      else if (m.path.length < m.level.arrows) hint = on;
    }
    const keys = document.activeElement?.classList.contains("spot");
    move(beside(r), STEP, WHERE_UP, place(Math.min(r, m.rows.length - 1), c)[1]);
    if (m.atSummit()) move(here(), STEP * 1.6, WHERE_UP);
    bell([262, 294, 330, 392][m.at(r, c).type === SHRINE ? 3 : m.at(r, c).type === ITEM ? 1 : 0], m.at(r, c).type === SHRINE ? 0.55 : 0.3);
    refresh(); tell();
    if (keys) nextFocus(c);
  }

  function nextFocus(c) {
    const on = [...slope.querySelectorAll(".spot[tabindex='0']")].sort((a, b) => Math.abs(a.dataset.col - c) - Math.abs(b.dataset.col - c))[0];
    (on || ($("walk").disabled ? $("back") : $("walk"))).focus({ preventScroll: true });
  }

  /** On the first mountain a mistake is told at once. */
  function lost() {
    const short = m.path.flatMap((c, r) => m.at(r, c).type === SHRINE && m.owed(r).some((n, kind) => n > most(kind)) ? [r] : []);
    marks = short; dead = true;
    if (short.length) {
      const r = short[0], n = m.owed(r);
      say(`That shrine still asks for ${count(n)}, and there ${Math.max(...n) === 1 ? "isn’t one" : "aren’t enough"} above you from here. Step back.`);
    } else say(`No way on from here makes ${m.goal} devotions and keeps them. Step back.`);
  }
  /** The most of a kind that can still be passed from here, gates aside. */
  function most(kind) {
    const at = (r, c) => m.at(r, c).type === ITEM && m.at(r, c).kind === kind ? 1 : 0;
    let best = new Map(m.path.length ? [[m.path.at(-1), 0]] : [0, 1, 2, 3, 4].map(c => [c, 0]));
    for (let r = m.path.length; r < m.rows.length; r++) {
      const to = new Map();
      for (const [f, n] of best) for (const c of [f - 1, f, f + 1]) if (c >= 0 && c < WIDTH && m.at(r, c).type !== NONE) to.set(c, Math.max(to.get(c) ?? 0, n + at(r, c)));
      best = to;
    }
    return Math.max(0, ...best.values());
  }

  /** Back to having climbed so many steps, from anywhere. */
  function returnTo(n) {
    finish();
    m.path.length = n;
    state = "climb"; said = []; homeRow = -1; glow = []; marks = []; hint = -1; dead = false; echo = -1; swing = 0; pace = 1;
    $("done").hidden = true;
    const from = dusk;
    move(here(), from ? 0.7 : STEP, WHERE_UP);
    if (from) acts.at(-1).each = u => { dusk = from * (1 - u); };
    if (m.level.arrows && n < m.level.arrows) hint = wayOn(m);
    speak(); refresh(); tell();
  }

  function showMe() {
    begin(); finish();
    hint = wayOn(m); dead = hint < 0; marks = [];
    say(hint < 0 ? "No way on from here keeps every devotion you’ve made. Step back, and ask again." : "The arrow shows a way that keeps every devotion.");
    refresh();
  }

  // ---- the walk home ----

  function walkHome() {
    begin(); finish();
    state = "walk"; said = m.walkHome(); homeRow = m.rows.length; pace = 1; hint = -1; marks = [];
    say(m.level.home);
    bell(196, 1);
    let light = 0, merit = 0;
    acts.push({ time: EVENING, each: u => { dusk = u; } });
    swing = echo = calm.matches ? -1 : 0;
    for (let r = m.rows.length - 1; r >= 0; r--) {
      const p = m.on(r), now = said[r];
      acts.push({ time: DOWN, move: () => beside(r), where: WHERE_DOWN, end: () => {
        homeRow = r; dirty = true;
        if (p.type !== SHRINE) { if (p.type === ITEM) { say(""); bell(294, 0.3); } return; }
        const bring = count(now.had, kind => p.want[kind]) || "none";
        if (now.lit) { light++; merit += now.merit; say(`It asked for ${count(p.want)}. You bring ${bring}.`); bell([392, 440, 523, 587, 659, 784][Math.min(5, light - 1)], 0.8); }
        else { say(`It asked for ${count(p.want)}. You bring ${bring}. It stays dark.`); bell(147, 0.6); }
        score(light, merit);
      } });
      if (p.type === SHRINE) acts.push(now.lit ? { time: LIGHT, each: u => { glow[r] = u; } } : { time: 0 }, { time: now.lit ? PAUSE : DARK_PAUSE });
    }
    acts.push({ time: DOWN, move: () => FOOT, where: WHERE_DOWN, end: home });
    score(0, 0);
    refresh();
  }
  const score = (light, merit) => { $("goal").textContent = m.gold ? `Merit: ${merit} of ${m.goal}` : `Devotions kept: ${light} of ${made()}`; };

  function home() {
    state = "home"; homeRow = -0.5; pace = 1;
    settled = performance.now() + 800;      // a tap meant to hurry the walk must not climb again before the end has been seen
    const merit = m.merit(), kept = m.kept(), all = made();
    if (!m.won()) {
      const first = said.findLastIndex((x, r) => m.on(r).type === SHRINE && !x.lit);
      say(m.gold ? `You bring home ${merit} merit. The mountain asks for ${m.goal}. Tap any step to climb again from there.`
        : `You kept ${kept} of ${all}. Tap any step to climb again from there${first > 0 ? "" : ", or start over"}.`);
      $("told").textContent = `${all - kept} ${all - kept === 1 ? "shrine stays" : "shrines stay"} dark.`;
      refresh();
      if (document.activeElement === document.body || document.activeElement === $("walk")) $("back").focus({ preventScroll: true });
      return;
    }
    const gold = m.gold && merit >= m.gold, last = which === ALL.length - 1;
    won.add(which);
    say("");
    $("praise").textContent = gold ? "The gold seal" : m.gold ? "Home, with enough" : "Every one kept";
    $("score").textContent = m.gold ? `You bring home ${merit} merit.${gold ? "" : ` ${m.gold} earns the gold seal.`}` : `${all} devotions made, and ${all} kept.`;
    $("words").textContent = m.level.won;
    $("on").textContent = last ? gold ? "Back to the first mountain" : "Climb for the gold seal" : ALL[which + 1].go;
    $("again").hidden = last && !gold;
    $("again").textContent = "Climb it again";
    $("seal").hidden = !gold;
    $("done").classList.toggle("gold", !!gold);
    document.querySelectorAll("[data-pin]").forEach(b => b.classList.toggle("won", won.has(+b.dataset.pin)));
    refresh();
    [523, 659, 784].forEach((p, i) => setTimeout(() => bell(p, 0.8), i * 160));
    acts.push({ time: 0.5, end: () => { $("done").hidden = false; $("praise").focus({ preventScroll: true }); } });
  }

  // ---- moving ----

  let eye = 0;                 // the height on the mountain at the top of the picture, in its units
  const aim = (y, where) => clamp(y - tall * where, top(), LOW - tall);
  function camera(y) { slope.scrollTop = (y - top()) * s; eye = y; }
  function move(to, time, where, y = to[1]) { acts.push({ time, move: () => to, where, y }); }
  /** Whatever is still moving on the way up has arrived. */
  function finish() { while (acts.length && state !== "walk") run(acts[0].time + 1); pace = 1; }
  function run(dt) {
    const a = acts[0];
    if (a.at === undefined) { a.at = 0; if (a.move) { a.from = [...walker]; a.to = a.move(); a.eye = slope.scrollTop / s + top(); a.aim = aim(a.y ?? a.to[1], a.where); } }
    a.at += dt;
    const u = a.time ? clamp(a.at / a.time) : 1, e = calm.matches ? 1 : ease(u);
    if (a.move) { walker = [mix(a.from[0], a.to[0], e), mix(a.from[1], a.to[1], e)]; camera(mix(a.eye, a.aim, e)); }
    a.each?.(calm.matches ? 1 : u);
    dirty = true;
    if (u === 1) { acts.shift(); a.end?.(); return a.at - a.time; }
    return 0;
  }
  function advance(dt) {
    clock += dt;
    if (state === "walk" || echo >= 0) {
      if (swing >= 0 && swing < 4) swing += dt;
      if (echo >= 0) { echo += dt / 3.2; if (echo > 1) echo = -1; }
    }
    let left = dt * pace;
    while (acts.length && left > 0) left = run(left);
  }

  // ---- fingers, mice and keys ----

  /** The mountain scrolls under a finger or a wheel only once it is being played: until then the page does. */
  function begin() { if (!playing) { playing = true; slope.classList.add("playing"); } }
  let drag = null, dragged = false;
  slope.addEventListener("pointerdown", e => { dragged = false; if (e.pointerType === "mouse" && !e.button) { begin(); drag = { y: e.clientY, top: slope.scrollTop }; } });
  addEventListener("pointermove", e => { if (!drag) return; const d = e.clientY - drag.y; if (Math.abs(d) > 5) dragged = true; if (dragged && state !== "walk") slope.scrollTop = drag.top - d; });
  addEventListener("pointerup", () => { drag = null; });
  slope.addEventListener("click", e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } else if (state === "walk") pace = 4; begin(); }, true);
  slope.addEventListener("scroll", () => {
    dirty = true;
    const up = slope.scrollTop / s + top() < aim(here()[1], state === "climb" ? WHERE_UP : WHERE_DOWN) - 60;
    $("look").textContent = up ? "Back down" : "Look up";
    $("look").classList.toggle("down", up);
  }, { passive: true });
  $("look").onclick = () => {
    if (state === "walk") return;
    begin(); finish();
    const to = $("look").classList.contains("down") ? aim(here()[1], state === "climb" ? WHERE_UP : WHERE_DOWN) : top();
    const from = slope.scrollTop / s + top();
    acts.push({ time: 0.4 + Math.abs(to - from) / 4000, each: u => camera(mix(from, to, ease(u))) });
  };
  slope.addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey || state === "walk") return;
    const near = [...slope.querySelectorAll(".spot[tabindex='0']")], i = near.indexOf(document.activeElement);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") near[clamp((i < 0 ? 0 : i) + (i < 0 ? 0 : e.key === "ArrowRight" ? 1 : -1), 0, near.length - 1)]?.focus({ preventScroll: true });
    else if (e.key === "ArrowUp") (near[i] || near[0])?.click();
    else if (e.key === "ArrowDown" || e.key === "Backspace") { if (m.path.length) { const c = m.path.at(-1); $("back").click(); nextFocus(c); } }
    else return;
    e.preventDefault();
  });
  $("back").onclick = () => { begin(); if (m.path.length && state !== "walk") { returnTo(m.path.length - 1); bell(262, 0.3); } };
  $("restart").onclick = () => { begin(); if (state !== "walk") returnTo(0); };
  $("show").onclick = showMe;
  $("walk").onclick = () => { if (state === "walk") pace = 4; else walkHome(); };
  const goTo = i => { start(i); begin(); nextFocus(2); $("play").scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" }); };
  $("on").onclick = () => goTo(which < ALL.length - 1 ? which + 1 : $("seal").hidden ? which : 0);
  $("again").onclick = () => goTo(which);
  document.querySelectorAll("[data-pin]").forEach(b => { b.onclick = () => { start(+b.dataset.pin); begin(); }; });

  // ---- snow ----

  const snow = new Image(), pieces = new Image(), gate = new Image();
  let sky = null;
  function makeSnow() {
    const gl = ground.getContext("webgl", { alpha: false, antialias: false });
    if (!gl || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision) return null;
    const p = gl.createProgram();
    for (const [kind, id] of [[gl.VERTEX_SHADER, "vertex"], [gl.FRAGMENT_SHADER, "fragment"]]) {
      const sh = gl.createShader(kind);
      gl.shaderSource(sh, $(id).textContent.trim()); gl.compileShader(sh); gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return null; }
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(p, "place");
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, snow);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const u = Object.fromEntries(["size", "scale", "view", "high", "dusk", "clock"].map(n => [n, gl.getUniformLocation(p, n)]));
    return () => {
      gl.viewport(0, 0, ground.width, ground.height);
      gl.uniform2f(u.size, ground.width, ground.height); gl.uniform1f(u.scale, k); gl.uniform1f(u.view, eye);
      gl.uniform1f(u.high, clamp(-eye / (m.rows.length * UP))); gl.uniform1f(u.dusk, dusk); gl.uniform1f(u.clock, calm.matches ? 1 : clock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  // ---- drawing: each thing is painted once at the size of the screen's own pixels, and then set down on whole ones ----

  const g = things.getContext("2d"), painted = new Map();
  const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
  const context = c => { const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; return x; };
  function keep(key, make) { let c = painted.get(key); if (!c) painted.set(key, c = make()); return c; }
  function tinted(key, by, make) {
    return keep(`${key} ${by}`, () => {
      const day = keep(key, make), c = canvas(day.width, day.height), x = context(c);
      x.drawImage(day, 0, 0); x.globalCompositeOperation = "multiply"; x.fillStyle = by; x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = "destination-in"; x.drawImage(day, 0, 0);
      return c;
    });
  }
  const units = () => g.setTransform(k, 0, 0, k, -LEFT * k, -eye * k);      // everything but put() draws in the mountain's units
  const NIGHT = "rgb(128,133,219)", LATE = "rgb(214,209,245)";
  /** Sets down a painted thing with its top left corner there, in the mountain's units, in the colours of the hour. */
  function put(key, x, y, make, a = 1, night = dusk, by = NIGHT) {
    const px = Math.round((x - LEFT) * k), py = Math.round((y - eye) * k), day = keep(key, make);
    if (py > things.height || py + day.height < 0) return;
    const late = night > 0 ? tinted(key, by, make) : null;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = a < 1 ? a * (1 - night) : a;
    if (night < 1) g.drawImage(day, px, py);
    if (late) { g.globalAlpha = a * night; g.drawImage(late, px, py); }
    g.globalAlpha = 1;
    units();
  }
  const piece = (i, size) => () => {
    const c = canvas(CELL[0] * size * k, CELL[1] * size * k);
    context(c).drawImage(pieces, i % 8 * SHEET[0], Math.floor(i / 8) * SHEET[1], ...SHEET, 0, 0, CELL[0] * size * k, CELL[1] * size * k);
    return c;
  };
  const stand = (i, x, y, size = 1, a = 1, night = dusk, by) => put(`${i} ${size.toFixed(3)}`, x - STAND[0] * size, y - STAND[1] * size, piece(i, size), a, night, by);

  // the paper tags (tag.gd): words, kinds as numbers, and merit as [n]
  function tagOf(p, want = p.want) {
    const parts = [];
    want.forEach((n, kind) => { if (n) parts.push(String(n), kind); });
    if (p.gives >= 0) parts.push("+", p.gives);
    if (p.merit) parts.push([p.merit]);
    return parts;
  }
  const plate = p => p.type === GATE ? ROSE : p.keeps ? BLUE : p.gives >= 0 ? YELLOW : PAPER;
  const ruler = context(canvas(1, 1));
  const wide = part => { if (typeof part !== "string") return Array.isArray(part) ? 36 : 30; ruler.font = `800 29px ${FONT}`; return ruler.measureText(part).width + 1; };
  const width = parts => parts.reduce((sum, part) => sum + wide(part), 14);
  /** A tag at so many pixels to the unit. Its middle is at 7 + half its width across and 23 down. */
  function paintTag(parts, colour, z) {
    const w = width(parts), c = canvas((w + 14) * z, 48 * z), x = context(c);
    x.scale(z, z); x.translate(7, 5);
    const box = (d, r) => { x.beginPath(); x.roundRect(d, d, w - 2 * d, 36 - 2 * d, r); };
    x.save(); x.shadowColor = "rgba(8,15,64,.4)"; x.shadowBlur = 4 * z; x.shadowOffsetY = 2.5 * z; x.fillStyle = INK; box(0, 11); x.fill(); x.restore();
    x.fillStyle = colour; box(2.2, 9); x.fill();
    let at = 7;
    for (const part of parts) {
      if (Array.isArray(part)) coin(x, part[0], at + 18, 18);
      else if (typeof part === "string") { x.font = `800 29px ${FONT}`; x.fillStyle = INK; x.fillText(part, at, 28.5); }
      else icon(x, part, at + 14, 19, 0.47);
      at += wide(part);
    }
    return c;
  }
  function coin(x, n, cx, cy) {
    const disc = (r, c) => { x.fillStyle = c; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
    disc(16, INK); disc(14, "#ffc238");
    x.font = `800 ${n < 10 ? 25 : 21}px ${FONT}`; x.fillStyle = "#8a0e0c"; x.textAlign = "center"; x.fillText(n, cx, cy + (n < 10 ? 9 : 7.6)); x.textAlign = "left";
  }
  const LOWS = [36, 31, 36];
  function icon(x, kind, cx, cy, size) {
    const i = kind === 2 ? FLOWER : kind, z = size * 0.86;
    x.drawImage(pieces, i % 8 * SHEET[0], Math.floor(i / 8) * SHEET[1], ...SHEET, cx - STAND[0] * z, cy + LOWS[kind] * z - STAND[1] * z, CELL[0] * z, CELL[1] * z);
  }
  function tag(p, x, y, a) {
    const parts = tagOf(p), w = width(parts), t = Math.min(1.14, 134 / w);
    put(`tag ${parts.join()} ${plate(p)}`, x - (w / 2 + 7) * t, y - 23 * t, () => paintTag(parts, plate(p), t * k), a, dusk, LATE);
  }

  const below = (r, c) => { const [x, y] = place(r, c); return [x, y + 54]; };

  const lamp = (() => {
    const c = canvas(256, 256), x = context(c), r = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, a] of [[0, 0.85], [0.25, 0.46], [0.55, 0.13], [1, 0]]) r.addColorStop(at, `rgba(255,189,87,${a})`);
    x.fillStyle = r; x.fillRect(0, 0, 256, 256);
    return c;
  })();
  function shine(x, y, w, a) { if (a > 0) { g.globalAlpha = a; g.drawImage(lamp, x - w / 2, y - w * 0.43, w, w * 0.86); g.globalAlpha = 1; } }
  function oval(x, y, r, flat, angle = 0) { g.beginPath(); g.ellipse(x, y, r, r * flat, angle, 0, 7); }
  function ring(x, y, r, wideness, colour, from = 0, to = 7) { g.lineWidth = wideness; g.strokeStyle = colour; g.beginPath(); g.ellipse(x, y, r, r * 0.46, 0, from, to); g.stroke(); }

  const dot = () => {
    const c = canvas(13 * k, 10 * k), x = context(c);
    x.scale(k, k);
    for (const [dx, dy, paint] of [[1.2, 1.8, "rgba(255,255,255,.4)"], [0, 0, "rgba(56,97,189,.55)"]]) { x.fillStyle = paint; x.beginPath(); x.ellipse(5 + dx, 4 + dy, 4.3, 2.8, 0, 0, 7); x.fill(); }
    return c;
  };
  function trails(r) {
    for (let c = 0; c < 5; c++) {
      if (!open.has(r * 5 + c) || state !== "climb") continue;
      const [tx, ty] = place(r, c);
      for (const b of r ? [c - 1, c, c + 1] : [-9]) {
        if (r && (b < 0 || b > 4 || m.at(r - 1, b).type === NONE)) continue;
        if (!(r === m.path.length && (!r || b === m.path.at(-1)) || open.has((r - 1) * 5 + b))) continue;
        const [fx, fy] = r ? place(r - 1, b) : [FOOT[0], FOOT[1] - 20];
        for (let i = 2; i < 7; i++) put("dot", mix(fx, tx, i / 8) - 5, mix(fy, ty, i / 8) + 16, dot);
      }
    }
  }
  function footprints() {
    let from = FOOT;
    const to = m.path.map((c, r) => { const [x, y] = place(r, c); return [x, y + 20]; });
    if (m.atSummit()) to.push([summit()[0], summit()[1] + 30]);
    for (const at of to) {
      const dx = at[0] - from[0], dy = at[1] - from[1], d = Math.hypot(dx, dy), n = Math.floor(d / 19), angle = Math.atan2(dy, dx);
      for (let i = 1; i < n; i++) {
        const side = i % 2 ? 7.5 : -7.5, x = mix(from[0], at[0], i / n) + dy / d * side, y = mix(from[1], at[1], i / n) - dx / d * side;
        if (y < eye - 20 || y > eye + tall + 20) continue;
        g.fillStyle = `rgba(${mix(255, 168, dusk)},${mix(255, 168, dusk)},${mix(255, 242, dusk)},${mix(0.66, 0.44, dusk)})`; oval(x + 1.2, y + 1.8, 8, 0.55, angle); g.fill();
        g.fillStyle = `rgba(${mix(56, 18, dusk)},${mix(97, 18, dusk)},${mix(189, 61, dusk)},.88)`; oval(x, y, 8, 0.55, angle); g.fill();
        if (dusk) { g.fillStyle = `rgba(212,214,255,${0.62 * dusk})`; oval(x, y, 6.5, 0.55, angle); g.fill(); }
      }
      from = at;
    }
  }

  function scenery(r) {
    for (let c = 0; c < 5; c++) {
      const n = (r * 31 + c * 17) % 7;
      if (m.at(r, c).type === NONE && n < 5) { const [x, y] = place(r, c); stand(n < 2 ? BUSH : GRASS, x + n * 9 - 20, y + 34, 0.72 + n * 0.05, 0.95); }
    }
  }

  function drawPlace(r, c) {
    const p = m.at(r, c), [x, y] = place(r, c), on = m.path[r] === c, a = on || open.has(r * 5 + c) && state === "climb" ? 1 : FADE, lit = on ? glow[r] || 0 : 0;
    stand(MOUND, x, y + 23, 0.98, a);
    if (lit) stand(MOUND, x, y + 23, 0.98, lit * 0.6, 1, "rgb(255,224,178)");
    if (marks.includes(r) && on) { ring(x, y + 26, 61, 12, "rgba(38,18,26,.55)"); ring(x, y + 21, 61, 9, "#db2924"); }
    if (state === "climb" && r === m.path.length && m.near(c) && !m.shut(c)) {
      const w = 59 + (calm.matches ? 0 : Math.sin(clock * 2.6) * 2.5);
      ring(x, y + 26, w, 12, "rgba(38,18,26,.55)"); ring(x, y + 21, w, 9, GOLD); ring(x, y + 18, w + 1.5, 3, "#fff0ad", Math.PI * 0.95, Math.PI * 1.75);
    }
    if (p.type === ITEM) stand(INCENSE + p.kind, x, y + 26, 1, a);
    else if (p.type === SHRINE) {
      const i = p.keeps ? BLUES : p.gives >= 0 ? GOLDS : BROWNS;
      stand(i, x, y + 26, 1, a);
      if (lit) stand(i + 1, x, y + 26, 1, lit, 0);
      if (on && said.length && r >= homeRow && !said[r].lit) for (const [w, paint] of [[13, INK], [7, "#db2924"]]) {
        g.lineCap = "round"; g.lineWidth = w; g.strokeStyle = paint; g.beginPath(); g.moveTo(x - 13, y - 12); g.lineTo(x + 13, y + 14); g.moveTo(x + 13, y - 12); g.lineTo(x - 13, y + 14); g.stroke(); g.lineCap = "butt";
      }
      tag(p, ...below(r, c), a);
    } else if (p.type === GATE) {
      stand(on || enough(m.behind(), p.want) ? GATES : BARRED, x, y + 26, 1, a);
      tag(p, ...below(r, c), a);
    }
  }

  const half = i => () => { const c = canvas(140 * k, 147 * k); context(c).drawImage(gate, i * 240, 0, 240, 252, 0, 0, 140 * k, 147 * k); return c; };
  function drawSummit() {
    const [x, y] = summit();
    if (y + 200 < eye) return;
    stand(MOUND, x, y + 42, 3); stand(MOUND, x, y + 22, 2.1);
    stand(BUSH, x + 118, y + 34, 0.95); stand(GRASS, x - 128, y + 40, 0.95);
    put("gate", x - 70, y - 115.5, half(0));
    const turn = swing > 0 && swing < 4 ? Math.sin(swing * 9) * 0.3 * (1 - swing / 4) : 0;
    if (!turn) return put("bell", x - 70, y - 115.5, half(1), 1, dusk * 0.6);
    g.save(); g.translate(x, y - 85.75); g.rotate(turn);
    for (const [c, a] of [[keep("bell", half(1)), 1], [tinted("bell", NIGHT, half(1)), dusk * 0.6]]) { g.globalAlpha = a; g.drawImage(c, -70, -29.75, 140, 147); }
    g.restore();
  }

  function arrow(x, y, off) {
    g.save(); g.translate(x, y); g.rotate(0.87); g.translate(0, -off);
    g.beginPath(); [[0, 0], [-27, -29], [-11, -29], [-11, -58], [11, -58], [11, -29], [27, -29]].forEach(p => g.lineTo(...p)); g.closePath();
    g.lineJoin = "round"; g.lineWidth = 11; g.strokeStyle = INK; g.stroke(); g.fillStyle = GOLD; g.fill(); g.restore();
  }

  function flakes() {
    const wrap = (x, n) => (x % n + n) % n;
    for (let i = 0; i < 40; i++) {
      const x = wrap(i * 97.3 + Math.sin(clock * 0.5 + i) * 26 + clock * (6 + i % 5), VIEW), y = wrap(i * 211.7 + clock * (26 + i % 7 * 6) - eye * 0.35, tall);
      g.fillStyle = `rgba(255,255,255,${0.8 - 0.3 * dusk})`; g.beginPath(); g.arc(x + LEFT, y + eye, 1.8 + i % 3 * 0.9, 0, 7); g.fill();
    }
  }

  function draw() {
    eye = slope.scrollTop / s + top();
    sky?.();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (sky) g.clearRect(0, 0, things.width, things.height);
    else { const c = g.createLinearGradient(0, 0, 0, things.height); c.addColorStop(0, dusk > 0.5 ? "#33306b" : "#b9d2f6"); c.addColorStop(1, dusk > 0.5 ? "#504d99" : "#d8e8ff"); g.fillStyle = c; g.fillRect(0, 0, things.width, things.height); }
    units();
    const first = Math.max(0, Math.floor(-(eye + tall) / UP) - 2), last = Math.min(m.rows.length - 1, Math.floor(-eye / UP) + 1);
    for (let r = first; r <= last; r++) trails(r);
    footprints();
    for (let r = first; r <= last; r++) if (glow[r]) { const [x, y] = place(r, m.path[r]); shine(x, y + 6, 430 * (0.6 + 0.4 * glow[r]), glow[r]); }
    shine(walker[0] + 20, walker[1] + 4, 210, 0.55 * dusk);
    drawSummit();
    for (let r = last; r >= first; r--) { scenery(r); for (let c = 0; c < 5; c++) if (m.at(r, c).type !== NONE) drawPlace(r, c); }
    stand(WALKER, walker[0], walker[1] + 26 + (calm.matches ? 0 : Math.sin(clock * 2) * 0.8), 1.04, 1, dusk * 0.65);
    for (let r = first; r <= last; r++) if (r < m.path.length && Math.abs(place(r, m.path[r])[1] + 16 - walker[1]) < 40 && m.on(r).type >= SHRINE) tag(m.on(r), ...below(r, m.path[r]), 1);
    if (echo >= 0) for (let i = 0; i < 3; i++) { const e = clamp(echo * 1.5 - i * 0.22), [x, y] = summit(); if (e) { g.lineWidth = 5 * (1 - e) + 1; g.strokeStyle = `rgba(255,189,87,${0.55 * (1 - e)})`; g.beginPath(); g.arc(x, y - 42, 40 + e * 420, 0, 7); g.stroke(); } }
    if (hint >= 0 && state === "climb" && !m.atSummit()) { const r = m.path.length, [x, y] = place(r, hint), bare = m.at(r, hint).type === SNOW; arrow(x + (bare ? 20 : 31), y + (bare ? 2 : -46), calm.matches ? 4 : 9 * Math.abs(Math.sin(clock * 3.2))); }
    if (!calm.matches) flakes();
    drawStrip(); drawTally();
  }

  // ---- the devotions above the mountain (strip.gd), and what is behind you (tally.gd) ----

  let stripWas = "", tallyWas = "";
  function drawStrip() {
    const rows = m.path.flatMap((c, r) => m.at(r, c).type === SHRINE ? [r] : []);
    const all = rows.map(r => {
      const p = m.on(r);
      if (said.length) return [tagOf(p), r < homeRow ? PAPER : said[r].lit ? KEPT : BROKEN];
      const owed = m.level.counts ? m.owed(r) : p.want;
      return m.level.counts ? owed.some(n => n) ? [tagOf(p, owed), plate(p)] : [tagOf(p), KEPT] : [tagOf(p), plate(p)];
    });
    const key = JSON.stringify([which, all, strip.width, strip.height]);
    if (key === stripWas) return;
    stripWas = key;
    const x = strip.getContext("2d"), W = strip.width / sharp, H = strip.height / sharp, long = part => part.reduce((sum, [t]) => sum + width(t) + 7, -7);
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, strip.width, strip.height);
    if (!all.length) return;
    let best = null;
    for (let n = 1; n < 4; n++) {
      const each = Math.ceil(all.length / n), lines = Array.from({ length: n }, (_, i) => all.slice(i * each, (i + 1) * each)).filter(l => l.length);
      const z = Math.min(0.92, H / lines.length / 41, W / Math.max(...lines.map(long)));
      if (!best || z > best.z * 1.02) best = { z, lines };
    }
    const z = best.z * sharp;
    best.lines.forEach((line, i) => {
      let at = strip.width / 2 - long(line) * z / 2;
      const y = strip.height / 2 + (i - (best.lines.length - 1) / 2) * 41 * z;
      for (const [parts, colour] of line) { x.drawImage(paintTag(parts, colour, z), Math.round(at - 7 * z), Math.round(y - 23 * z)); at += (width(parts) + 7) * z; }
    });
  }
  function drawTally() {
    const has = said.length ? homeRow >= m.rows.length ? [0, 0, 0] : said[Math.max(0, Math.ceil(homeRow))].has : m.behind(), words = said.length ? "You bring" : "Behind you";
    const key = [words, has, tally.width, which].join();
    if (key === tallyWas) return;
    tallyWas = key;
    const x = tally.getContext("2d"), z = tally.height / 40, kinds = m.level.kinds;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, tally.width, tally.height); x.scale(z, z);
    x.imageSmoothingQuality = "high"; x.fillStyle = "#fff6e2"; x.font = `700 21px ${FONT}`;
    let at = tally.width / z / 2 - (x.measureText(words).width + kinds.length * 66) / 2;
    x.fillText(words, at, 27.5);
    at += x.measureText(words).width + 14;
    x.font = `800 25px ${FONT}`;
    for (const kind of kinds) { icon(x, kind, at + 14, 20, 0.44); x.fillText(has[kind], at + 32, 29); at += 66; }
  }

  // ---- sizes ----

  function fitCanvas(c, w, h) { c.width = Math.round(w * sharp); c.height = Math.round(h * sharp); }
  function measure() {
    const w = view.clientWidth, h = view.clientHeight;
    s = w / VIEW; sharp = Math.min(devicePixelRatio || 1, 3); k = s * sharp; tall = h / s;
    for (const c of [ground, things]) fitCanvas(c, w, h);
    fitCanvas(strip, strip.clientWidth, strip.clientHeight); fitCanvas(tally, tally.clientWidth, tally.clientHeight);
    slope.style.setProperty("--s", s);
    painted.clear(); stripWas = tallyWas = ""; dirty = true;
    if (m) camera(aim(here()[1], state === "climb" ? WHERE_UP : WHERE_DOWN));
  }

  // ---- bells, only if asked for ----

  let audio = null;
  $("sound").onclick = e => {
    const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
    e.currentTarget.setAttribute("aria-pressed", on);
    if (on) { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); bell(392, 1); }
  };
  function bell(pitch, loud) {
    if (!audio || $("sound").getAttribute("aria-pressed") !== "true") return;
    const now = audio.currentTime;
    for (const [of, level, long] of [[1, 0.2, 3.2], [2.01, 0.07, 2], [2.76, 0.04, 1.2], [5.4, 0.012, 0.5]]) {
      const o = audio.createOscillator(), v = audio.createGain();
      o.frequency.value = pitch * of;
      v.gain.setValueAtTime(0, now); v.gain.linearRampToValueAtTime(level * loud, now + 0.006); v.gain.exponentialRampToValueAtTime(1e-4, now + long);
      o.connect(v).connect(audio.destination); o.start(now); o.stop(now + long);
    }
  }

  // ---- off we go ----

  const loaded = (image, src) => new Promise(done => { image.onload = image.onerror = done; image.src = src; });
  Promise.all([loaded(snow, "img/snow.webp"), loaded(pieces, "img/pieces.webp"), loaded(gate, "img/bell.webp")]).then(() => {
    sky = makeSnow();
    measure(); start(0); measure();
    view.classList.add("ready");
    let size = "", seen = true, last = 0, drawn = 0;
    new ResizeObserver(() => { const now = [view.clientWidth, view.clientHeight, strip.clientWidth, devicePixelRatio].join(); if (now !== size) { size = now; measure(); } }).observe(view);
    // off the screen the mountain rests, and a finger on it scrolls the page again
    new IntersectionObserver(e => { seen = e[0].isIntersecting; if (!seen && state !== "walk") { playing = false; slope.classList.remove("playing"); } }).observe(view);
    const frame = t => {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (t - last) / 1000 || 0);
      last = t;
      if (seen) {
        advance(dt);
        if (dirty || !calm.matches && t - drawn > 30) { dirty = false; drawn = t; draw(); }
      }
    };
    requestAnimationFrame(frame);
  });
})();
