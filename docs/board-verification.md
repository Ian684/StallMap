# PYNQ board verification

## Scope and result

Both PYNQ-Z2 and PYNQ-ZU were programmed with Vivado 2022.2 overlays built from this repository using the upgraded AXI-Lite wrapper (`board/pynqzu/stallmap_axi_lite.v`) with an integrated cycle-accurate hardware Streaming BIST engine and exact handshake counters (`0x18..0x30`).

All three tests passed on both boards (`all_pass: true`):

1. Single-beat smoke test (`0x12345678`).
2. 512-beat back-to-back streaming BIST (`payload = 0xA5000000 ^ idx`, no downstream stall).
3. 512-beat streaming BIST with LFSR-driven downstream backpressure (`out_ready` stalled pseudo-randomly).

| Board | FPGA | PYNQ | AXI-Lite base | WNS / TNS (ns) | LUT / FF | Single-beat | 512-beat back-to-back | 512-beat LFSR BP |
|---|---|---|---:|---:|---:|---|---|---|
| PYNQ-Z2 | XC7Z020-CLG400-1 | 2.5 | `0x40000000` | `1.294 / 0.000` | `816 (1.53%) / 983 (0.92%)` | PASS (`0x12345678`) | PASS (`512/512`, `0 err`, `522 cyc`, `0.9808 b/c`) | PASS (`512/512`, `0 err`, `677 cyc`, `0.7563 b/c`) |
| PYNQ-ZU | XCZU5EG-SFVC784-1-E | 3.0.1 | `0xA0000000` | `5.480 / 0.000` | `1570 (1.34%) / 1591 (0.68%)` | PASS (`0x12345678`) | PASS (`512/512`, `0 err`, `522 cyc`, `0.9808 b/c`) | PASS (`512/512`, `0 err`, `677 cyc`, `0.7563 b/c`) |

Both boards matched the final expected payload (`0xa50001ff`) with zero errors and identical cycle counts (`522` cycles back-to-back, `677` cycles under LFSR backpressure).

## Root cause of prior 512-beat failure

The earlier wrapper exposed `in_valid` and `out_ready` as sticky level registers without 1-cycle pulse generation or hardware counters. Slow Python AXI-Lite MMIO writes flooded the 24-slot pipeline (`s0(2)+q0(1)+s1(1)+q1(4)+s2(3)+q2(12)+s3(1)`) with duplicate beats for thousands of 100 MHz cycles and missed output handshakes. The wrapper now preserves `0x00..0x14` compatibility, fixes `0x00` readback and 4-byte `s_axi_wstrb`, and adds hardware BIST/counters (`0x18..0x30`).

## Reproducing

Run on the board via `board/verify_stallmap.py`:

```sh
python3 verify_stallmap.py --bit stallmap_z2.bit --addr 0x40000000 --beats 512
python3 verify_stallmap.py --bit stallmap.bit    --addr 0xA0000000 --beats 512
```

Overlays were built with Vivado 2022.2 (in-process flow) from:

- [`board/pynqz2/build_overlay.tcl`](../board/pynqz2/build_overlay.tcl)
- [`board/pynqzu/build_overlay.tcl`](../board/pynqzu/build_overlay.tcl)
- [`board/pynqzu/stallmap_axi_lite.v`](../board/pynqzu/stallmap_axi_lite.v)
- [`board/verify_stallmap.py`](../board/verify_stallmap.py)
