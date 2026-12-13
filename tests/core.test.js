const test = require("node:test"),
  a = require("node:assert/strict");
const m = require("../core"),
  emit = require("../rtl"),
  report = require("../cli"),
  v = require("../examples/vision.json");
const r = m.solve(v);
const copy = () => structuredClone(v);
test("exhaustive, budgeted search and minimax selection", () => {
  a.equal(r.rows.length, 245);
  a.equal(r.base.worst, 1422);
  a.deepEqual(r.best.depths, [1, 4, 12]);
  a.deepEqual(r.best.times, [782, 791, 522]);
  a.equal(
    r.rows.find((x) => x.depths.every((d) => d === x.depths[0])).worst,
    929,
  );
  a.equal(new Set(r.rows.map((x) => x.depths.join())).size, 245);
  for (let x of r.rows) a.ok(x.words <= 18 && x.worst >= 791);
});
test("frontier has no strictly dominant solution and covers all points", () => {
  const f = r.rows.filter((x) => x.front);
  a.equal(f.length, 12);
  for (let x of f)
    a.ok(
      !r.rows.some(
        (y) =>
          y.worst <= x.worst &&
          y.words <= x.words &&
          (x.worst !== y.worst || x.words !== y.words),
      ),
    );
  for (let x of r.rows)
    a.ok(f.some((y) => y.worst <= x.worst && y.words <= x.words));
});
test("single queue counterfactuals", () => {
  const s = m.sensitivity(r, r.best);
  a.equal(s[0].higher.cycles, 0);
  a.equal(s[1].lower.cycles, 60);
  a.equal(s[2].lower.cycles, 100);
});
test("no stalls matches registered latency and II equation", () => {
  for (let ii = 1; ii <= 7; ii++) {
    const c = copy();
    c.stages[2].ii = ii;
    const s = m.run(c, [1, 1, 1], c.cases[2]);
    a.equal(s.cycles, 11 + ii * 511);
  }
});
test("depth one supports same-edge push and pop without bypass", () => {
  const s = m.run(v, [1, 1, 1], v.cases[2], true);
  a.equal(s.history[2].push[1], 0);
  a.equal(s.history[3].push[1], 1);
  a.equal(s.history[4].push[1], 2);
  a.equal(s.history[4].count[0], 1);
});
test("stalls hold valid payload and all IDs drain", () => {
  const s = m.run(v, [3, 5, 7], v.cases[1], true);
  let received = 0;
  for (let [i, x] of s.history.entries()) {
    if (x.output && !x.ready) a.equal(s.history[i + 1].output, x.output);
    if (x.output && x.ready) a.equal(x.output, ++received);
    if (x.input && !x.inReady) a.equal(s.history[i + 1].input, x.input);
  }
  a.equal(received, v.beats);
});
test("reject bad bounds, never-ready inputs, duplicates and empty domains", () => {
  for (let patch of [
    { beats: 0 },
    { width: 1.5 },
    { mhz: -5 },
    { budget: 2 },
    { choices: [1, 1] },
    { choices: [] },
    { stages: [] },
    { cases: [] },
    { cases: [v.cases[0], v.cases[0]] },
    { cases: [{ ...v.cases[0], ready: "000" }] },
  ])
    a.throws(() => m.solve({ ...v, ...patch }));
});
test("guard search complexity", () => {
  let c = copy();
  c.stages.push(...c.stages);
  c.budget = 256;
  a.throws(() => m.plans(c), /4096/);
  a.throws(() => m.run(v, [1, 1, 1], v.cases[0], false, { left: 5 }), /limit/);
});
test("activity CSV uses cycle-major format", () => {
  a.deepEqual(m.patterns("ready,allow0,allow1\r\n1,1,0\r\n0,1,1", 2), {
    ready: "10",
    allow: ["11", "01"],
  });
  a.throws(() => m.patterns("ready,allow0\n0,2", 1));
  a.throws(() => m.patterns("bad\n0,0", 1));
});
test("AccelScope import preserves lane width and effective II", () => {
  const s =
    "core,lanes,banks_per_buffer,ii,depth,model_mhz\nx8_split16,8,2,4,5,132.41";
  a.deepEqual(m.schedule(s, "x8_split16", 2), {
    stage: { name: "x8_split16", latency: 5, ii: 4 },
    width: 256,
    mhz: 132,
  });
  a.throws(() => m.schedule(s, "missing", 8));
});
test("portable CSV and RTL match plan", () => {
  a.equal(m.csv(r).trim().split("\n").length, 246);
  a.match(emit(v, r.best.depths), /sm_fifo #\(32,12\) q2/);
});
test("offline report escapes project names", () => {
  const c = copy();
  c.name = "</script><script>oops</script>";
  const html = report(c);
  a.ok(!html.includes(c.name));
  a.equal(html.split("</script>").length, 2);
});
