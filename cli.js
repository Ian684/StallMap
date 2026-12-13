const fs = require("node:fs"),
  path = require("node:path"),
  m = require("./core"),
  emit = require("./rtl");
function report(c) {
  const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
  return read("view.html").replace("/*BUNDLE*/", () =>
    [
      read("core.js"),
      read("rtl.js"),
      "const initial=" + JSON.stringify(c).replaceAll("<", "\\u003c") + ";",
      read("app.js"),
    ].join("\n"),
  );
}
function main(args) {
  const [input, dir, ...opt] = args;
  if (
    !input ||
    !dir ||
    (opt.length && !["--trace", "--accelscope"].includes(opt[0]))
  )
    throw Error(
      "node cli.js project.json NEW_DIR [--trace activity.csv | --accelscope schedules.csv core banks index]",
    );
  const read = (p) => fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
  const c = m.validate(JSON.parse(read(input)));
  if (opt[0] === "--trace") {
    if (opt.length !== 2) throw Error("Provide one activity CSV");
    c.cases = [
      { name: "Imported", ...m.patterns(read(opt[1]), c.stages.length) },
    ];
  } else if (opt.length) {
    const i = +opt[4];
    if (opt.length !== 5 || !Number.isInteger(i) || !c.stages[i])
      throw Error("Expected CSV, core, banks, zero-based stage index");
    const { stage, width, mhz } = m.schedule(read(opt[1]), opt[2], +opt[3]);
    c.stages[i] = stage;
    c.width = width;
    c.mhz = mhz;
  }
  const r = m.solve(c),
    d = r.best.depths;
  fs.mkdirSync(dir);
  const put = (name, x) =>
    fs.writeFileSync(
      path.join(dir, name),
      typeof x === "string" ? x : JSON.stringify(x, null, 2) + "\n",
    );
  put("project.json", c);
  put("index.html", report(c));
  put("plans.csv", m.csv(r));
  put("stallmap.sv", emit(c, d));
  put("summary.json", {
    baseline: r.base,
    equal: r.rows.find((x) => x.depths.every((d) => d === x.depths[0])),
    selected: r.best,
    sensitivity: m.sensitivity(r, r.best),
    configurations: r.rows.length,
    cases: c.cases.map((t) => ({ name: t.name, ...m.run(c, d, t) })),
  });
  console.log(
    `${r.rows.length} plans | depths ${d} | worst ${r.base.worst} -> ${r.best.worst} cycles | ${dir}/index.html`,
  );
}
if (require.main === module)
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
module.exports = report;
