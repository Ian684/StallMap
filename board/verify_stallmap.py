"""Cycle-accurate PYNQ-Z2 / PYNQ-ZU verification runner for StallMap.

Usage on board (inside Jupyter or SSH):
    python3 verify_stallmap.py --bit stallmap_z2.bit --addr 0x40000000 --beats 512
    python3 verify_stallmap.py --bit stallmap.bit    --addr 0xA0000000 --beats 512
"""
import argparse
import json
import time

from pynq import MMIO, Overlay

REG_CTRL         = 0x00
REG_DIN          = 0x04
REG_IV           = 0x08
REG_ORY          = 0x0C
REG_DOUT         = 0x10
REG_STATUS       = 0x14
REG_BIST_LEN     = 0x18
REG_IN_COUNT     = 0x1C
REG_OUT_COUNT    = 0x20
REG_ERR_COUNT    = 0x24
REG_BIST_STATUS  = 0x28
REG_LATCHED_DOUT = 0x2C
REG_CYCLE_COUNT  = 0x30


def reset_dut(mmio: MMIO) -> None:
    mmio.write(REG_IV, 0)
    mmio.write(REG_ORY, 0)
    mmio.write(REG_CTRL, 1)  # assert soft_rst
    time.sleep(0.001)
    mmio.write(REG_CTRL, 0)  # release soft_rst


def run_single_beat_smoke(mmio: MMIO, payload: int = 0x12345678) -> dict:
    reset_dut(mmio)
    mmio.write(REG_DIN, payload)
    mmio.write(REG_IV, 1)
    mmio.write(REG_ORY, 1)
    time.sleep(0.001)
    dout = mmio.read(REG_DOUT)
    latched = mmio.read(REG_LATCHED_DOUT)
    return {
        "name": "single_beat_smoke",
        "expected": hex(payload),
        "dout": hex(dout),
        "latched_dout": hex(latched),
        "pass": (dout == payload) or (latched == payload),
    }


def run_bist(mmio: MMIO, beats: int, backpressure: bool, timeout_s: float = 2.0) -> dict:
    reset_dut(mmio)
    mmio.write(REG_BIST_LEN, beats)
    ctrl = 0x06 if backpressure else 0x04  # bit2=start, bit1=bp_en
    mmio.write(REG_CTRL, ctrl)

    t0 = time.monotonic()
    status = 0
    while time.monotonic() - t0 < timeout_s:
        status = mmio.read(REG_BIST_STATUS)
        if status & 0x2:  # bist_done
            break
        time.sleep(0.001)

    in_cnt = mmio.read(REG_IN_COUNT)
    out_cnt = mmio.read(REG_OUT_COUNT)
    err_cnt = mmio.read(REG_ERR_COUNT)
    cycles = mmio.read(REG_CYCLE_COUNT)
    latched = mmio.read(REG_LATCHED_DOUT)
    done = bool(status & 0x2)
    hw_pass = bool(status & 0x4)
    return {
        "name": "bist_lfsr_backpressure" if backpressure else "bist_back_to_back",
        "beats": beats,
        "done": done,
        "hw_pass": hw_pass,
        "in_count": in_cnt,
        "out_count": out_cnt,
        "err_count": err_cnt,
        "cycles": cycles,
        "throughput_beats_per_cycle": round(out_cnt / cycles, 4) if cycles else 0.0,
        "last_dout": hex(latched),
        "expected_last": hex(0xA5000000 ^ (beats - 1)),
        "pass": done and hw_pass and in_cnt == beats and out_cnt == beats and err_cnt == 0,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--bit", required=True)
    ap.add_argument("--addr", type=lambda x: int(x, 0), required=True)
    ap.add_argument("--size", type=lambda x: int(x, 0), default=0x1000)
    ap.add_argument("--beats", type=int, default=512)
    args = ap.parse_args()

    ov = Overlay(args.bit)
    _ = ov
    mmio = MMIO(args.addr, args.size)

    results = [
        run_single_beat_smoke(mmio),
        run_bist(mmio, args.beats, backpressure=False),
        run_bist(mmio, args.beats, backpressure=True),
    ]
    report = {
        "bitstream": args.bit,
        "base_addr": hex(args.addr),
        "all_pass": all(r["pass"] for r in results),
        "results": results,
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
