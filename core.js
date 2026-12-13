const StallMap = (() => {
  function check(ok, msg) {
    if (!ok) throw Error(msg);
  }
  function validate(c) {
    const num = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
    const name = (x) => typeof x === "string" && x.trim() && x.length <= 45;
    check(c && name(c.name), "Project name: 1–45 characters");
    check(
      num(c.beats, 1, 65536) && num(c.width, 1, 512) && num(c.mhz, 1, 2000),
      "Invalid beats (1–65536), width (1–512) or MHz (1–2000)",
    );
    const { stages, choices, cases, budget } = c;
    check(
      Array.isArray(stages) &&
        num(stages.length, 2, 8) &&
        stages.every(
          (s) => s && name(s.name) && num(s.latency, 1, 64) && num(s.ii, 1, 64),
        ),
      "Use 2–8 stages with latency and II in 1–64",
    );
    check(
      Array.isArray(choices) &&
        num(choices.length, 1, 10) &&
        choices.every((x, i) => num(x, 1, 256) && (!i || x > choices[i - 1])),
      "Depth choices must be increasing integers in 1–256",
    );
    check(
      num(budget, choices[0] * (stages.length - 1), 1792),
      "Budget must fit the smallest configuration (max 1792 words)",
    );
    const pattern = (x) =>
      typeof x === "string" && /^[01]{1,8192}$/.test(x) && x.includes("1");
    check(
      Array.isArray(cases) &&
        num(cases.length, 1, 12) &&
        cases.every(
          (t) =>
            t &&
            name(t.name) &&
            pattern(t.ready) &&
            Array.isArray(t.allow) &&
            t.allow.length === stages.length &&
            t.allow.every(pattern),
        ),
      "Each case needs a nonzero binary ready and one allow pattern per stage",
    );
    check(
      new Set(cases.map((x) => x.name)).size === cases.length,
      "Duplicate case name",
    );
    return c;
  }
  function plans(c) {
    const rows = [];
    function visit(a, left) {
      if (a.length === c.stages.length - 1) {
        rows.push(a);
        check(
          rows.length <= 4096,
          "More than 4096 configurations. Reduce choices or budget.",
        );
        return;
      }
      for (const d of c.choices)
        if (d + (c.stages.length - 2 - a.length) * c.choices[0] <= left)
          visit([...a, d], left - d);
    }
    visit([], c.budget);
    return rows;
  }
  // One pass from sink to source computes ready. Register updates follow at the edge.
  function run(c, depths, test, trace = false, quota = { left: 3000000 }) {
    const s = c.stages,
      n = s.length,
      pipe = s.map((x) => new Int32Array(x.latency)),
      pos = s.map(() => 0),
      cool = s.map(() => 0);
    const queues = depths.map((d) => new Int32Array(d)),
      heads = depths.map(() => 0),
      count = heads.slice(),
      peak = heads.slice(),
      full = heads.slice(),
      area = heads.slice();
    const advance = [],
      take = [],
      out = [],
      enable = [],
      blocked = pos.slice(),
      starved = pos.slice(),
      history = [],
      born = new Int32Array(c.beats + 1);
    let sent = 0,
      received = 0,
      cycles = 0,
      sum = 0,
      max = 0,
      sinkStalls = 0;
    while (received < c.beats) {
      check(
        --quota.left >= 0,
        "Simulation limit exceeded. Reduce beats, cases or combinations.",
      );
      let t = cycles++,
        ready = +test.ready[t % test.ready.length];
      for (let i = n - 1; i >= 0; i--) {
        out[i] = pipe[i][pos[i]];
        enable[i] = +test.allow[i][t % test.allow[i].length];
        const downstream =
          i === n - 1 ? ready : count[i] < depths[i] || take[i + 1];
        advance[i] = !out[i] || !!downstream;
        if (!advance[i]) blocked[i]++;
        const can = advance[i] && !cool[i] && enable[i];
        const data = i ? queues[i - 1][heads[i - 1]] : sent + 1;
        take[i] = can && (i ? count[i - 1] > 0 : sent < c.beats) ? data : 0;
        if (can && !take[i] && i) starved[i]++;
      }
      const valid = out[n - 1],
        inReady = +(advance[0] && !cool[0] && !!enable[0]);
      if (trace && history.length < 65536)
        history.push({
          t,
          input: sent < c.beats ? sent + 1 : 0,
          inReady,
          enable: enable.slice(),
          output: valid,
          ready,
          count: count.slice(),
          push: take.slice(),
          blocked: advance.map((x) => +!x),
        });
      if (take[0]) born[++sent] = t;
      if (valid && ready) {
        check(valid === ++received, "Ordering error");
        let delay = t - born[valid];
        sum += delay;
        max = Math.max(delay, max);
      } else if (valid) sinkStalls++;
      for (let i = 0; i < n; i++) {
        if (advance[i]) {
          pipe[i][pos[i]] = take[i];
          pos[i] = (pos[i] + 1) % pipe[i].length;
        }
        cool[i] = take[i] ? s[i].ii - 1 : Math.max(0, cool[i] - 1);
        if (i === n - 1) break;
        area[i] += count[i];
        if (count[i] === depths[i]) full[i]++;
        if (out[i] && advance[i]) {
          queues[i][(heads[i] + count[i]) % depths[i]] = out[i];
          count[i]++;
        }
        if (take[i + 1]) {
          heads[i] = (heads[i] + 1) % depths[i];
          count[i]--;
        }
        check(count[i] >= 0 && count[i] <= depths[i], "FIFO occupancy error");
        peak[i] = Math.max(count[i], peak[i]);
      }
    }
    return {
      cycles,
      peak,
      full,
      blocked,
      starved,
      sinkStalls,
      mean: sum / received,
      max,
      area,
      ...(trace ? { history } : {}),
    };
  }
  function solve(c) {
    validate(c);
    const quota = { left: Math.floor(48000000 / c.stages.length) };
    const rows = plans(c).map((depths) => {
      const times = c.cases.map((t) => run(c, depths, t, false, quota).cycles);
      return {
        depths,
        words: depths.reduce((a, b) => a + b),
        times,
        worst: Math.max(...times),
        total: times.reduce((a, b) => a + b),
      };
    });
    const base = rows[0];
    rows.sort(
      (a, b) => a.worst - b.worst || a.words - b.words || a.total - b.total,
    );
    let min = Infinity;
    for (let r of rows) {
      r.front = r.words < min;
      min = Math.min(min, r.words);
    }
    return { rows, base, best: rows[0] };
  }
  // Keep all other depths fixed and re-use exhaustive sweep results.
  function sensitivity(result, row) {
    const same = result.rows.filter(
      (x) => x.depths.reduce((n, d, i) => n + (d !== row.depths[i]), 0) === 1,
    );
    return row.depths.map((depth, i) => {
      const neighbors = same
        .filter((x) => x.depths[i] !== depth)
        .sort((a, b) => a.words - b.words);
      function delta(x) {
        return x ? { depth: x.depths[i], cycles: x.worst - row.worst } : null;
      }
      return {
        depth,
        lower: delta(neighbors.filter((x) => x.depths[i] < depth).at(-1)),
        higher: delta(neighbors.find((x) => x.depths[i] > depth)),
      };
    });
  }
  function csv({ rows }) {
    return (
      [
        "depths,words,worst_cycles,frontier," +
          rows[0].times.map((_, i) => "case_" + (i + 1)).join(","),
        ...rows.map((r) =>
          [r.depths.join(":"), r.words, r.worst, +r.front, ...r.times].join(
            ",",
          ),
        ),
      ].join("\n") + "\n"
    );
  }
  function patterns(s, n) {
    const lines = s.trim().split(/\r?\n/),
      header = [
        "ready",
        ...Array.from({ length: n }, (_, i) => "allow" + i),
      ].join(",");
    check(
      lines.shift() === header && lines.length && lines.length <= 8192,
      "Expected " + header + " followed by 1–8192 cycles",
    );
    const v = Array(n + 1).fill("");
    for (const row of lines) {
      const a = row.split(",");
      check(
        a.length === v.length && a.every((x) => x === "0" || x === "1"),
        "Bad cycle row",
      );
      a.forEach((b, i) => (v[i] += b));
    }
    return { ready: v[0], allow: v.slice(1) };
  }
  function schedule(text, core, banks) {
    const [head, ...lines] = text.trim().split(/\r?\n/);
    const row = lines
      .map((line) =>
        Object.fromEntries(
          head.split(",").map((k, i) => [k, line.split(",")[i]]),
        ),
      )
      .find((x) => x.core === core && +x.banks_per_buffer === banks);
    check(
      row &&
        /^[A-Za-z0-9_]+$/.test(core) &&
        Number.isInteger(+row.lanes) &&
        +row.lanes > 0,
      "Unknown AccelScope core or bank count",
    );
    return {
      stage: { name: core, latency: +row.depth, ii: +row.ii },
      width: 32 * row.lanes,
      mhz: Math.floor(+row.model_mhz),
    };
  }
  return { validate, plans, solve, run, csv, sensitivity, patterns, schedule };
})();
if (typeof module !== "undefined") module.exports = StallMap;
