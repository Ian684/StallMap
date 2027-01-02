# PYNQ board verification

## Scope and result

The PYNQ-Z2 and PYNQ-ZU were each programmed with a StallMap overlay built from this repository. On both boards, the overlay loaded and the AXI-Lite register path returned the single test payload `0x12345678`.

This is a **single-beat smoke test**, not a complete streaming or performance validation. A subsequent 512-beat test reported 512 input-side admissions but observed zero output-valid transfers on both boards. That test did not pass; the accepted-input count was not reconciled against output transfers. Do not interpret the smoke test as proof of sustained throughput, backpressure behavior, or correctness for a complete batch.

| Board | FPGA | PYNQ | AXI-Lite base | Result |
|---|---|---|---:|---|
| PYNQ-Z2 | XC7Z020-CLG400-1 | 2.5 | `0x40000000` | Overlay loaded; single payload readback matched; 512-beat test did not pass |
| PYNQ-ZU | XCZU5EG-SFVC784-1-E | 3.0.1 | `0xA0000000` | Overlay loaded; single payload readback matched; 512-beat test did not pass |

Overlays were built with Vivado 2022.2. The scripts and shared AXI-Lite wrapper are:

- [`board/pynqz2/build_overlay.tcl`](../board/pynqz2/build_overlay.tcl)
- [`board/pynqzu/build_overlay.tcl`](../board/pynqzu/build_overlay.tcl)
- [`board/pynqzu/stallmap_axi_lite.v`](../board/pynqzu/stallmap_axi_lite.v)

Run the applicable script from the repository root in a Vivado Tcl batch environment:

```sh
vivado -mode batch -source board/pynqz2/build_overlay.tcl
vivado -mode batch -source board/pynqzu/build_overlay.tcl
```

Each script writes the `.bit` and `.hwh` files under its ignored `build/pynqz2/` or `build/pynqzu/` directory. The generated overlay is a basic AXI-Lite test harness, not a checked-in bitstream.

## Limitations

The 512-beat result leaves continuous ready/valid operation unverified. The Python AXI-Lite polling test is not a cycle-accurate stream driver, and its input-side count alone cannot establish one-for-one delivery. A future streaming test should capture each output handshake and compare the complete payload sequence and count before claiming full board validation. No clock-rate, timing-closure, or sustained-throughput measurement is claimed.
