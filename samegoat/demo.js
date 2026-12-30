// The demo at the top of the page: Ava marks chores done, Mama confirms them, and the points
// carry the goat toward Movie night. The same loop the app runs, without iCloud.
(() => {
  const GOAL = 20, START = 10;
  const CHORES = [
    { emoji: "🛏️", name: "Make your bed", pts: 3 },
    { emoji: "🐶", name: "Feed the dog", pts: 4 },
    { emoji: "👟", name: "Put your shoes away", pts: 2 },
    { emoji: "🧸", name: "Tidy the playroom", pts: 6 },
    { emoji: "🎒", name: "Pack your backpack", pts: 3 },
  ];
  const $ = (id) => document.getElementById(id);
  const list = $("chores"), review = $("review"), empty = $("empty"), hint = $("hint");
  const won = $("won"), points = $("points"), togo = $("togo"), fill = $("fill"), sailor = $("sailor");
  let state, score;

  function reset() {
    state = CHORES.map(() => "todo");   // todo, waiting, done or back
    score = START;
    won.hidden = true;
    say("Try it: tap one of Ava’s chores.");
    draw();
  }

  function say(text) { hint.textContent = text; }

  function draw(fresh = -1) {
    list.innerHTML = "";
    CHORES.forEach((c, i) => {
      const s = state[i], li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.className = s;
      b.disabled = s === "waiting" || s === "done";
      const tag = s === "waiting" ? '<span class="tag">Waiting for Mama</span>'
        : s === "back" ? '<span class="tag back">Sent back: try again</span>'
        : `<span class="pts">+${c.pts} points</span>`;
      b.innerHTML = `<span class="emoji" aria-hidden="true">${c.emoji}</span><span class="what"><b>${c.name}</b>${tag}</span>` +
        `<span class="mark" aria-hidden="true">${s === "done" ? "✓" : ""}</span>`;
      b.setAttribute("aria-label", s === "done" ? `${c.name}, done` : s === "waiting" ? `${c.name}, waiting for Mama` : `Mark ${c.name} done, ${c.pts} points`);
      b.addEventListener("click", () => markDone(i));
      li.append(b);
      list.append(li);
    });

    review.innerHTML = "";
    state.forEach((s, i) => {
      if (s !== "waiting") return;
      const c = CHORES[i], li = document.createElement("li");
      if (i === fresh) li.className = "new";
      li.innerHTML = `<span class="who" aria-hidden="true">🦊</span><span class="what"><b>${c.name}</b><span class="pts">Ava · ${c.pts} pts</span></span>`;
      const no = button("no", "↩", `Send ${c.name} back to Ava`, () => decide(i, false));
      const ok = button("ok", "✓", `Approve ${c.name}, ${c.pts} points`, () => decide(i, true));
      li.append(no, ok);
      review.append(li);
    });
    empty.hidden = review.children.length > 0;

    const left = Math.max(0, GOAL - score), at = Math.min(1, score / GOAL) * 100;
    points.textContent = score;
    togo.textContent = left ? `${left} more points for Movie night.` : "Movie night is yours!";
    fill.style.width = at + "%";
    sailor.style.left = at + "%";
  }

  function button(kind, text, label, act) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "act " + kind;
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", act);
    return b;
  }

  function markDone(i) {
    state[i] = "waiting";
    draw(i);
    say(`Sent to Mama. Now confirm “${CHORES[i].name}” on her phone.`);
    // on a phone the two screens are stacked, so bring Mama's into view
    const mama = review.closest(".phone").getBoundingClientRect();
    if (mama.bottom > innerHeight - 90) review.closest(".phone").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function decide(i, approved) {
    const c = CHORES[i];
    if (!approved) {
      state[i] = "back";
      draw();
      say(`Sent back. Ava can have another go at “${c.name}”.`);
      return;
    }
    state[i] = "done";
    score += c.pts;
    draw();
    points.classList.remove("bump");
    void points.offsetWidth;
    points.classList.add("bump");
    if (score >= GOAL) {
      say("");
      setTimeout(() => { won.hidden = false; $("won-title").focus(); }, 750);
    } else {
      say(`+${c.pts} points for Ava. ${GOAL - score} to go: tap another chore.`);
    }
  }

  $("again").addEventListener("click", () => { reset(); list.querySelector("button").focus(); });
  reset();

  // the App Store bar on phones, once the hero's own button has scrolled away
  const bar = $("bar"), heroBuy = document.querySelector(".pitch .buy"), end = document.querySelector(".last");
  if ("IntersectionObserver" in window) {
    let pastHero = false, atEnd = false;
    const show = () => bar.classList.toggle("on", pastHero && !atEnd);
    new IntersectionObserver(([e]) => { pastHero = !e.isIntersecting && e.boundingClientRect.top < 0; show(); }).observe(heroBuy);
    new IntersectionObserver(([e]) => { atEnd = e.isIntersecting; show(); }).observe(end);
  }
})();
