// Leave this site: replace the current history entry so Back doesn't return here.
(function () {
  var exit = document.getElementById("exit");
  var target = exit.getAttribute("href");
  function leave(event) {
    if (event) event.preventDefault();
    window.open(target, "_self", "noreferrer");
    window.location.replace(target);
  }
  exit.addEventListener("click", leave);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") leave(event);
  });
})();

// Detection scorecard: one mark per sample, in the order of the legend.
(function () {
  var marks = document.getElementById("marks");
  if (!marks) return;
  var byName = 1286, certOnly = 276, missed = 32, columns = 50;
  var total = byName + certOnly + missed;
  var html = "";
  for (var i = 0; i < total; i++) {
    var kind = i < byName ? "" : i < byName + certOnly ? "c" : "m";
    html += '<i class="' + kind + '" style="--r:' + Math.floor(i / columns) + '"></i>';
  }
  marks.innerHTML = html;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("IntersectionObserver" in window)) return;
  marks.classList.add("reveal");
  marks.style.visibility = "hidden";
  var seen = new IntersectionObserver(function (entries) {
    if (!entries[0].isIntersecting) return;
    marks.style.visibility = "";
    seen.disconnect();
  }, { threshold: 0.3 });
  seen.observe(marks);
})();
