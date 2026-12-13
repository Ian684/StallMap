const $ = (id) => document.getElementById(id),
  m = StallMap;
let c, r, row, test, sim, equal;
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
function apply(model) {
  try {
    const solved = m.solve(model);
    c = model;
    r = solved;
    equal = r.rows.find((x) => x.depths.every((d) => d === x.depths[0]));
    $("err").textContent = "";
    $("config").classList.remove("show");
    $("name").textContent = c.name;
    $("meta").textContent =
      `${c.beats} 拍 × ${c.width} bit　/　${c.mhz} MHz　/　${c.cases.length} 種情境　/　${r.rows.length} 組配置`;
    $("words").textContent = c.budget + " words";
    Object.assign($("budget"), {
      min: r.base.words,
      max: Math.max(c.budget, c.choices.at(-1) * (c.stages.length - 1)),
      value: c.budget,
    });
    $("test").replaceChildren(...c.cases.map((t, i) => new Option(t.name, i)));
    $("test").value = r.best.times.indexOf(r.best.worst);
    $("source").value = JSON.stringify(c, null, 2);
    choose(r.best);
  } catch (e) {
    $("config").classList.add("show");
    $("err").textContent = e.message;
    if (c) $("budget").value = c.budget;
  }
}
function choose(x) {
  row = x;
  test = +$("test").value;
  sim = m.run(c, x.depths, c.cases[test], true);
  $("state").textContent =
    x === r.best ? "推薦配置" : x === r.base ? "最小配置" : "比較模式";
  let cards = [
    ["最慢情境 · 週期", x.worst, "最小配置 " + r.base.worst + " 拍"],
    [
      "相對最小配置",
      (r.base.worst / x.worst).toFixed(2) + "×",
      "最佳等深 " + equal.worst + " 拍",
    ],
    [
      "FIFO 深度",
      x.depths.join(" / "),
      x.words + " words · " + x.words * c.width + " bits",
    ],
    [
      "最慢情境吞吐量",
      ((c.beats * c.mhz) / x.worst).toFixed(2),
      "Mbeats/s · 含填充與排空",
    ],
  ];
  $("cards").innerHTML = cards
    .map(
      ([k, v, t]) =>
        `<section><small>${k}</small><div class="num" style="${String(v).length > 11 ? "font-size:19px" : ""}">${v}</div><small>${t}</small></section>`,
    )
    .join("");
  $("timing").textContent =
    `本情境 ${sim.cycles} 拍 · ${(sim.cycles / c.mhz).toFixed(3)} µs · 平均延遲 ${sim.mean.toFixed(1)} 拍`;
  const idx = sim.blocked.indexOf(Math.max(...sim.blocked));
  $("reason").textContent = sim.blocked[idx]
    ? `${c.stages[idx].name} 輸出阻塞最多，共 ${sim.blocked[idx]} 拍。下游暫停接收有效資料 ${sim.sinkStalls} 拍。`
    : "本情境沒有輸出阻塞。";
  $("cursor").max = sim.history.length - 1;
  $("limits").textContent =
    `顯示前 ${sim.history.length} 拍。佇列數值取自上升緣前，滿載時可同拍讀寫。`;
  jump(sim.history.findIndex((x) => x.blocked.includes(1)));
  $("cost").replaceChildren(
    ...m.sensitivity(r, row).map(({ depth, lower }, i) => {
      const b = document.createElement("button");
      b.textContent =
        "Q" +
        (i + 1) +
        "　" +
        depth +
        (lower
          ? " → " +
            lower.depth +
            "　" +
            (lower.cycles >= 0 ? "+" : "") +
            lower.cycles +
            " 拍"
          : " 已最小");
      b.disabled = !lower;
      b.onclick = () =>
        choose(
          r.rows.find((x) =>
            x.depths.every(
              (d, j) => d === (j === i ? lower.depth : row.depths[j]),
            ),
          ),
        );
      return b;
    }),
  );
  drawChart();
  table();
}
function jump(n) {
  const i = Math.max(0, Math.min(sim.history.length - 1, n)),
    h = sim.history[i];
  $("cursor").value = i;
  $("tick").textContent = "T " + i;
  $("flow").innerHTML = c.stages
    .map((s, j) => {
      const d = row.depths[j],
        q = h.count[j];
      let z = h.blocked[j]
        ? "輸出阻塞"
        : h.push[j]
          ? "接收 #" + h.push[j]
          : !h.enable[j]
            ? "入口暫停"
            : "未接收";
      return (
        `<div class="stage"><b>${esc(s.name)}</b><br><small>L ${s.latency}　II ${s.ii}</small><div class="${h.blocked[j] ? "warn" : ""}">${z}</div></div>` +
        (d
          ? `<div class="fifo">Q${j + 1}　→<div class="track ${q === d ? "warn" : ""}"><div style="width:${(100 * q) / d}%"></div></div>${q} / ${d}</div>`
          : "")
      );
    })
    .join("");
  $("info").textContent =
    `輸入 ${h.input ? "#" + h.input + (h.inReady ? " 接收" : " 等待") : "已結束"}　·　輸出 ${h.output ? "#" + h.output + (h.ready ? " 送出" : " 保持") : "空拍"}　·　ready = ${h.ready}`;
  paint();
}
function paint() {
  const cv = $("wave"),
    g = cv.getContext("2d"),
    w = cv.clientWidth,
    h = 36 * (row.depths.length + 1) + 16;
  cv.width = 2 * w;
  cv.height = 2 * h;
  cv.style.height = h + "px";
  g.scale(2, 2);
  const a = sim.history,
    len = Math.min(116, a.length),
    t = +$("cursor").value,
    lo = Math.min(a.length - len, Math.max(0, t - Math.floor(len / 2))),
    dx = (w - 49) / len;
  cv.start = lo;
  cv.dx = dx;
  [...row.depths, 0].forEach((d, j) => {
    let y = 36 * j + 6;
    g.fillStyle = "#656782";
    g.font = "13px Consolas";
    g.fillText(d ? "Q" + (j + 1) : "Sink", 0, y + 18);
    g.fillStyle = "#f0f1f8";
    g.fillRect(46, y, w - 49, 27);
    for (let k = 0; k < len; k++) {
      const v = a[lo + k],
        q = d ? v.count[j] / d : +!v.ready;
      g.fillStyle = d ? (q === 1 ? "#f17e56" : "#7462cb") : "#37405a";
      g.fillRect(46 + dx * k, y + 27 * (1 - q), dx + 0.25, 27 * q);
    }
  });
  g.strokeStyle = "#101428";
  g.lineWidth = 1.6;
  g.strokeRect(46 + dx * (t - lo), 2, dx, h - 9);
}
function drawChart() {
  const a = r.rows,
    max = Math.max(...a.map((x) => x.words)),
    ymax = Math.max(...a.map((x) => x.worst)),
    ymin = r.best.worst;
  const X = (x) =>
      55 + ((x.words - r.base.words) * 351) / Math.max(1, max - r.base.words),
    Y = (x) => 179 - ((x.worst - ymin) * 145) / Math.max(1, ymax - ymin);
  let s =
    '<svg viewBox="0 0 435 224" font-family="Consolas" font-size="12" fill="#606681">';
  for (let i = 0; i < 4; i++)
    s += `<path d="M55 ${34 + (i * 145) / 3}h355" stroke="#e1e4ef"/><text x="2" y="${38 + (i * 145) / 3}">${Math.round(ymax - (i * (ymax - ymin)) / 3)}</text>`;
  let f = a.filter((x) => x.front);
  for (let x of a)
    s += `<circle cx="${X(x)}" cy="${Y(x)}" r="3" fill="#c6cadb"/>`;
  s += `<polyline fill="none" stroke="#6952cf" stroke-width="2" points="${f.map((x) => [X(x), Y(x)].join(",")).join(" ")}"/>`;
  for (let x of [...f, row])
    s += `<circle style="cursor:pointer" data-i="${a.indexOf(x)}" cx="${X(x)}" cy="${Y(x)}" r="${x === row ? 7 : 5}" fill="${x === row ? "#ff784b" : "#6952cf"}"><title>${x.depths.join("/")} · ${x.worst} cycles</title></circle>`;
  $("chart").innerHTML =
    s +
    `<text x="2" y="16">cycles</text><text x="53" y="204">${r.base.words}</text><text x="210" y="204">words</text><text x="394" y="204">${max}</text></svg>`;
}
function table() {
  $("table").innerHTML =
    "<table><thead><tr><th>深度</th><th>字數</th>" +
    c.cases.map((x) => "<th>" + esc(x.name) + "</th>").join("") +
    "<th>最慢</th></tr></thead><tbody>" +
    r.rows
      .map((x, i) =>
        $("front").checked && !x.front
          ? ""
          : `<tr class="${x === row ? "active" : ""}"><td><button data-i="${i}">${x.depths.join(" / ")}</button></td><td>${x.words}</td>${x.times.map((t) => "<td>" + t + "</td>").join("")}<td>${x.worst}</td></tr>`,
      )
      .join("") +
    "</tbody></table>";
}
function save(name, txt) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
for (let id of ["chart", "table"])
  $(id).onclick = (e) => {
    let el = e.target.closest("[data-i]");
    if (el) choose(r.rows[el.dataset.i]);
  };
$("budget").onchange = (e) => apply({ ...c, budget: +e.target.value });
$("front").onchange = table;
$("test").onchange = () => choose(row);
$("base").onclick = () => choose(r.base);
$("equal").onclick = () => choose(equal);
$("best").onclick = () => choose(r.best);
$("cursor").oninput = (e) => jump(+e.target.value);
$("wave").onclick = (e) =>
  jump(Math.floor((e.offsetX - 46) / e.target.dx) + e.target.start);
$("prev").onclick = () => jump(+$("cursor").value - 1);
$("next").onclick = () => jump(+$("cursor").value + 1);
$("stall").onclick = () => {
  const a = sim.history,
    i = +$("cursor").value;
  for (let j = 1; j <= a.length; j++) {
    let k = (i + j) % a.length;
    if (a[k].blocked.some((b, h) => b && !a[k - 1]?.blocked[h])) return jump(k);
  }
  $("info").textContent = "顯示範圍內沒有阻塞。";
};
$("csv").onclick = () => save("plans.csv", m.csv(r));
$("rtl").onclick = () => save("stallmap.sv", emit(c, row.depths));
$("save").onclick = () => save("project.json", $("source").value);
$("edit").onclick = () => $("config").classList.toggle("show");
$("reset").onclick = () => apply(initial);
$("run").onclick = () => {
  try {
    apply(JSON.parse($("source").value));
  } catch (e) {
    $("err").textContent = e.message;
  }
};
for (let id of ["load", "trace"])
  $(id).onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 2000000) throw Error("File too large");
      const text = await f.text(),
        draft = JSON.parse(id === "trace" ? $("source").value : text);
      if (id === "trace")
        draft.cases = [
          { name: "Imported", ...m.patterns(text, draft.stages.length) },
        ];
      $("source").value = JSON.stringify(m.validate(draft), null, 2);
      $("err").textContent = "";
    } catch (e) {
      $("err").textContent = e.message;
    } finally {
      e.target.value = "";
    }
  };
window.onresize = () => {
  if (sim) paint();
};
apply(initial);
