const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  { execFileSync: exec } = require("node:child_process");
const m = require("../core"),
  emit = require("../rtl"),
  c = require("../examples/vision.json");
async function main() {
  const { runYosys } = await import("@yowasp/yosys");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "stallmap-"));
  try {
    const include = exec(
      process.env.PYTHON || "python",
      [
        "-c",
        "import yowasp_yosys,pathlib;print(pathlib.Path(yowasp_yosys.__file__).parent/'share/include/backends/cxxrtl/runtime')",
      ],
      { encoding: "utf8" },
    ).trim();
    let src = "#include <iostream>\n#include <cstdint>\n",
      calls = "",
      vectors = "",
      seed = 81;
    function rnd() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed;
    }
    let r = m.solve(c);
    const alt = structuredClone(c);
    alt.stages[1].ii = 3;
    alt.stages[2].ii = 2;
    const random = () =>
      Array.from({ length: 73 }, () => +(rnd() % 7 >= 2)).join("");
    alt.cases = [
      { name: "random", allow: alt.stages.map(random), ready: random() },
    ];
    for (const [i, [cfg, d]] of [
      [c, r.best.depths],
      [c, r.base.depths],
      [alt, [3, 5, 7]],
    ].entries()) {
      m.validate(cfg);
      const sv = emit(cfg, d);
      const result = await runYosys(
        [
          "-q",
          "-p",
          `read_verilog -sv pipe.sv; prep -top stallmap; write_cxxrtl -namespace sm${i} model.cc; synth_ice40 -top stallmap; check -assert; tee -o stats.json stat -json`,
        ],
        { "pipe.sv": sv },
        { fetchProgress: () => {} },
      );
      const stats = JSON.parse(Buffer.from(result["stats.json"]).toString());
      console.log(
        "depths",
        d,
        "ice40 cells",
        Object.values(stats.modules)[0].num_cells_by_type,
      );
      fs.writeFileSync(path.join(tmp, "dut" + i + ".cc"), result["model.cc"]);
      src += `#include "dut${i}.cc"\n`;
      calls += `if(!verify<sm${i}::p_stallmap>(${cfg.cases.length}))return 1;\n`;
      for (const t of cfg.cases) {
        const a = m.run(cfg, d, t, true);
        vectors += a.cycles + "\n";
        for (const h of a.history)
          vectors +=
            [
              h.enable.reduce((v, b, j) => v | (b << j), 0),
              h.ready,
              h.input,
              h.inReady,
              h.output,
            ].join(" ") + "\n";
      }
    }
    src +=
      fs.readFileSync(path.join(__dirname, "verify.cpp"), "utf8") +
      "\nint main(){" +
      calls +
      "}\n";
    fs.writeFileSync(path.join(tmp, "main.cpp"), src);
    const exe = path.join(tmp, "verify.exe");
    exec(
      process.env.CXX || "g++",
      ["-std=c++17", "-I" + include, "main.cpp", "-o", exe],
      { cwd: tmp, stdio: "inherit" },
    );
    exec(exe, [], { input: vectors, stdio: ["pipe", "inherit", "inherit"] });
    const broken = vectors.split("\n");
    broken[1] = broken[1]
      .split(" ")
      .map((x, i) => (i === 3 ? 1 - x : x))
      .join(" ");
    const result = require("node:child_process").spawnSync(exe, [], {
      input: broken.join("\n"),
    });
    require("node:assert/strict").equal(result.status, 1);
    console.log("Negative control detected");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
