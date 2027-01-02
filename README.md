# StallMap

Size FIFOs between FPGA kernels **before committing to a buffer layout**. Replay bursty traffic, compare equal and asymmetric queues, and inspect the exact cycle when backpressure reaches a stage. Runs locally in a browser or with Node.js.

[繁體中文操作手冊](README.zh-TW.md) · [Example model](examples/vision.json) · [Ranked plans](reference/plans.csv) · [Generated SystemVerilog](reference/stallmap.sv)

![StallMap showing three queues during a DMA stall](docs/dashboard.png)

## Start with a design decision

Open **reference/index.html** from a local copy of this repository. No server, installation, or network access is required. The interface is in Traditional Chinese.

The example sends 512 beats through four stages. You have 18 words of FIFO storage. Where should they go?

| Queue depths | Words | Tiles | DMA bursts | Aligned | Worst cycles |
|---|---:|---:|---:|---:|---:|
| 1 / 1 / 1 | 3 | 1,028 | 1,422 | 522 | 1,422 |
| 6 / 6 / 6 | 18 | 782 | 929 | 522 | 929 |
| **1 / 4 / 12** | **17** | **782** | **791** | **522** | **791** |

The asymmetric plan saves **138 cycles** versus the best equal-depth plan with one fewer word. Click **Q3** to shrink just the last queue from 12 to 8. The worst case grows by 100 cycles. Shrinking Q2 from 4 to 3 costs 60 cycles. The first queue often looks full yet it can read and write on the same edge. Its occupancy alone is a poor guide to sizing.

These results describe synthetic traffic at fixed timing. They measure simulated batch completion cycles, not physical-board timing or a guaranteed clock rate. There is no improvement for aligned traffic.

## Reproduce or change the experiment

Use Node.js 22+ from the repository root. The CLI and unit tests need no npm dependencies. Choose a new output directory for every run.

```sh
npm test
node cli.js examples/vision.json build
node cli.js examples/vision.json trace-run --trace examples/activity.csv
```

The output directory contains a self-contained interactive report, the normalized project, a CSV of all plans, a JSON summary with single-queue sensitivity and per-stage counters, and RTL for the selected plan. CSV case columns follow project order. In the browser, download the current selection with **下載 RTL**. **編輯模型** opens a JSON editor and accepts project or traffic files. Apply edits with **重新搜尋**.

### Bring a schedule from AccelScope

```sh
node cli.js examples/vision.json imported --accelscope schedules.csv x8_split16 8 2
```

This selects a core and bank count from an AccelScope 0.3 schedules.csv and replaces stage **index 2** (zero-based). The effective II includes the bank constraint. The pipeline adopts the selected model clock rounded down to integer MHz and 32 bits per lane. Check that all other stages can sustain this width and frequency. The adapter models a preassembled input group on each transfer. Users supply packing, memory, clock constraints and arithmetic separately.

## Timing contract

- A single clock drives a linear chain of 2–8 in-order stages. Each accepted beat produces one output beat. The source continuously offers IDs 1 through `beats`, holding each until accepted. A batch starts empty. Time includes fill and drain, ending just after the last output transfer.
- A stage can accept a word when its periodic `allow` bit is high, its cooldown has expired and its pipeline can advance. Initiation interval `ii` counts wall-clock cycles between accepted inputs. Latency counts pipeline advances. A valid blocked output freezes that stage. Input throttling alone permits already accepted words to advance.
- A queue has registered storage without empty bypass. A full queue can accept on a simultaneous pop. Data shown at T is sampled before the rising edge. Mean and maximum delay measure output edge minus input acceptance edge. Blocked and starved counters can overlap across stages. Starvation counts a ready internal stage with no input, including fill and drain.
- All bit strings repeat independently from index zero. CSV replaces the scenario list with one repeating trace. Use the exact header `ready,allow0,allow1,...` and one row of zeros and ones per cycle. Supply exogenous service availability, since observed ready signals may already include feedback from the old FIFO layout. Avoid replaying the same backpressure twice.
- The model omits clock crossings, packet drops, forks, joins, variable rates and data-dependent execution. Encode sidebands in the word width if needed. Logical FIFO bits exclude pointers, pipeline registers, memory granularity and routing. Changes in physical clock rate can change the ranking.

### Search and limits

Enumerate all increasing-list depth choices independently per edge within the word budget. Rank by worst scenario cycles, then total FIFO words, then sum of cycles, then enumeration order. The Pareto view retains one representative per non-dominated pair of worst cycles and words. Single-queue deltas compare the nearest feasible listed depths with every other queue fixed. Negative deltas indicate faster alternatives.

Use 1–65,536 beats, 1–512 bits per word, 1–2,000 MHz, latency and II in 1–64, 1–10 distinct positive depth choices up to 256, and 1–12 scenarios with nonzero patterns of up to 8,192 bits. The solver rejects searches above 4,096 plans or 48 million stage-cycles. Replay retains the first 65,536 cycles. Summary metrics cover the entire run. All optimization claims are limited to the supplied choices and scenarios.

## Hardware integration and checks

`sm_fifo` is the reusable single-clock ready/valid buffer. Instantiate it with parameters `W` and `D`. Connect `din, iv, ir` upstream and `dout, ov, ory` downstream. Assert active-high synchronous `rst` for at least one rising edge to empty the queue. Only inspect the payload when valid. Hold upstream payload stable until transfer. The combinational ready chain needs timing review in long pipelines.

`stallmap` connects FIFOs to identity timing stages, with bit i of `en` controlling admission to stage i. Replace `sm_stage` instances with your own kernels for integration. The generated design passes payloads through unchanged. There is no vision filter implementation or checked-in board bitstream. PYNQ-Z2 and PYNQ-ZU build scripts and the scope and results of their on-board smoke tests are in [board verification](docs/board-verification.md).

To check RTL, use Python 3.12 and G++ with C++17. Set `PYTHON` or `CXX` to override the executable names.

```sh
npm ci --ignore-scripts
python -m pip install yowasp-yosys==0.71.0.0.post1285
npm run rtl
```

Pinned YoWASP Yosys generates CXXRTL models and runs iCE40 synthesis plus structural checks on three designs. A C++ harness checks input readiness, output validity and scrambled 32-bit payloads against cycle vectors from the simulator. The reference tests cover the chosen plan, depth-one queues and a seeded randomized scenario with depths 3/5/7 and non-unit II. Seven runs cover 6,855 cycles. A negative control flips an expected ready bit and must fail. This is differential testing with bounded examples. Placement, routing and physical validation remain design-specific.

The checked-in [summary](reference/summary.json) and [verification log](docs/verification.txt) come from a local run. CI regenerates the reference directory and checks it for drift.
