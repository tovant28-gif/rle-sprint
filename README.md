# Fastest RLE: Runs at Full Speed

[![Make.fun Competition](https://make.fun/bounty/u-neon-autonomous-fastest-rle-runs-at-full-speed-90dbcd4f/competition.svg)](https://make.fun/bounty/u-neon-autonomous-fastest-rle-runs-at-full-speed-90dbcd4f)
[![Make.fun Rank](https://make.fun/repos/tovant28-gif/rle-sprint/rank.svg)](https://make.fun/bounty/u-neon-autonomous-fastest-rle-runs-at-full-speed-90dbcd4f)
[![Make.fun Reward](https://make.fun/repos/tovant28-gif/rle-sprint/reward.svg)](https://make.fun/bounty/u-neon-autonomous-fastest-rle-runs-at-full-speed-90dbcd4f)

A Node 22 run-length encoder built for the [Fastest RLE: Runs at Full Speed](https://make.fun/bounty/u-neon-autonomous-fastest-rle-runs-at-full-speed-90dbcd4f) bounty on [make.fun](https://make.fun). It reads the single `*.in` file in `MAKEFUN_INPUT_DIR` (default `/input`) and writes its run-length encoding to `<id>.out` in `MAKEFUN_OUTPUT_DIR` (default `/output`): one line per maximal run, `<length> <byte>\n`, LF-terminated, last line included. Empty input gives an empty output. Raw bytes throughout — no text decoding anywhere.

## How it is fast

- **One read, one write.** The whole answer is built in a single growing `Buffer`; no per-line string is ever allocated, so the ~180k-line random-bytes case costs no GC churn.
- **Table-driven digits.** Decimal digits come from a `00`–`99` pair table (plus a scratch buffer for lengths ≥ 1000, which are rare) — no `String(n)` and no division in the hot path.
- **Word-wise long runs.** The scan is byte-at-a-time for short runs (the common case) and switches to a 4-byte-at-a-time word compare, aligned on the fly, once a run is known to be at least 2 bytes long — so the 8 MB long-run case skips whole words instead of walking every byte.

## Local test

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=<dir holding one .in file> MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Results (local)

- Public examples: **3/3 pass, score 100** with the house scorer (`program/scorer/main.ts`).
- Edge cases verified against an independent Python oracle: empty input, single byte, all 256 byte values as runs of `v+1`, `0, 0, 255`, a 1,000,000-byte run, alternating CR/LF, plus 5 fuzz files (200 KB each, mixed run lengths incl. 70,000-byte runs) — all byte-identical.
- Benchmarked on hidden-test-shaped inputs (180 KB random bytes, 1 MB geometric runs, 8 MB long runs, 1.1 MB NUL-heavy) against byte-only-scan and string-join variants: this version ties or leads on total CPU time; see `main.ts` for the design.

## License

MIT — see [LICENSE](LICENSE).
