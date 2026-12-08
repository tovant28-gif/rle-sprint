// Fastest RLE — run-length encoder, written from scratch for the
// "Fastest RLE: Runs at Full Speed" bounty.
//
// Reads the single *.in file in MAKEFUN_INPUT_DIR (default /input) and
// writes its run-length encoding to <id>.out in MAKEFUN_OUTPUT_DIR
// (default /output): one line per maximal run, "<length> <byte>\n"
// (LF-terminated, last line included). Empty input -> empty output.
// Raw bytes throughout: no text decoding anywhere.
//
// Speed notes:
//  * One readFileSync, one writeFileSync. The answer is built in a
//    single growing Buffer; no per-line string is ever allocated, so
//    the ~180k-line random-bytes case costs no GC churn.
//  * Decimal digits come from a 00..99 pair table (and a scratch
//    buffer for lengths >= 1000, which are rare), never from
//    String(n) or division in the hot path.
//  * The scan is byte-at-a-time for short runs (the common case) and
//    switches to a 4-byte-at-a-time word compare, aligned on the fly,
//    once a run is known to be at least 2 bytes long, so the 8 MB
//    long-run case skips whole words instead of walking every byte.
//  * Length-1 runs (nearly every run in the random-bytes test) emit
//    "1 <v>\n" inline with one capacity check, not two function
//    calls, since that test's answer is ~5.5x its input and holds
//    most of the entry's CPU time.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

// Decimal digit pairs "00".."99" as byte values, for branch-free
// two-digit writes. PAIRS[2*k] is the tens digit of k, PAIRS[2*k+1]
// the units digit.
const PAIRS = new Uint8Array(200);
for (let k = 0; k < 100; k++) {
  PAIRS[k * 2] = 48 + ((k / 10) | 0);
  PAIRS[k * 2 + 1] = 48 + (k % 10);
}

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The harness mounts exactly one case file in /input.
let inName = "";
for (const name of readdirSync(inputDir)) {
  if (name.endsWith(".in")) {
    inName = name;
    break;
  }
}
if (inName === "") throw new Error("no .in file in input dir");
const caseId = inName.slice(0, -3);

const data: Buffer = readFileSync(inputDir + "/" + inName);
const n = data.length;

// Output buffer: start near the input size (capped at 1 MiB), double
// when full. allocUnsafe: the bytes are all overwritten before use.
let cap = n < 65536 ? 65536 : n > 1048576 ? 1048576 : n;
let out = Buffer.allocUnsafe(cap);
let pos = 0;

function grow(need: number): void {
  let next = cap * 2;
  while (pos + need > next) next *= 2;
  const bigger = Buffer.allocUnsafe(next);
  out.copy(bigger, 0, 0, pos);
  out = bigger;
  cap = next;
}

// Append the decimal form of x (x >= 0). Fast paths for the lengths
// that dominate (1-2 digits); a scratch buffer for the rest.
const scratch = new Uint8Array(10);
function putUint(x: number): void {
  if (pos + 13 > cap) grow(13);
  if (x < 10) {
    out[pos++] = 48 + x;
  } else if (x < 100) {
    out[pos++] = PAIRS[x * 2];
    out[pos++] = PAIRS[x * 2 + 1];
  } else if (x < 1000) {
    out[pos++] = 48 + ((x / 100) | 0);
    const r = x % 100;
    out[pos++] = PAIRS[r * 2];
    out[pos++] = PAIRS[r * 2 + 1];
  } else {
    let m = 0;
    let v = x;
    while (v > 0) {
      scratch[m++] = 48 + (v % 10);
      v = (v / 10) | 0;
    }
    for (let k = m - 1; k >= 0; k--) out[pos++] = scratch[k];
  }
}

// Append " <byte>\n" for one run's byte value.
function putByte(v: number): void {
  if (pos + 6 > cap) grow(6);
  out[pos++] = 32; // space
  if (v < 10) {
    out[pos++] = 48 + v;
  } else if (v < 100) {
    out[pos++] = PAIRS[v * 2];
    out[pos++] = PAIRS[v * 2 + 1];
  } else {
    out[pos++] = 48 + ((v / 100) | 0);
    const r = v % 100;
    out[pos++] = PAIRS[r * 2];
    out[pos++] = PAIRS[r * 2 + 1];
  }
  out[pos++] = 10; // LF
}

// Word view for the long-run fast path. Only usable when the Buffer's
// storage is 4-byte aligned; readFileSync buffers normally are, but
// check rather than assume. u32 covers only whole words; the tail
// bytes are always finished byte-at-a-time below, so no byte past
// the end of the input is ever counted.
const aligned = (data.byteOffset & 3) === 0;
const u32: Uint32Array | null =
  aligned && n >= 8
    ? new Uint32Array(data.buffer, data.byteOffset, n >> 2)
    : null;

let i = 0;
while (i < n) {
  const cur = data[i];
  let j = i + 1;
  if (j < n && data[j] === cur) {
    // Run of at least 2: stretch it fast.
    if (u32 !== null) {
      const word = cur * 0x01010101;
      while (j < n && (j & 3) !== 0 && data[j] === cur) j++;
      if (j < n && (j & 3) === 0) {
        let w = j >> 2;
        const wEnd = n >> 2;
        while (w < wEnd && u32[w] === word) w++;
        j = w << 2;
      }
    }
    while (j < n && data[j] === cur) j++;
    putUint(j - i);
    putByte(cur);
  } else {
    // Length-1 run (the dominant case in the random-bytes test, whose
    // answer is ~5.5x its input): emit "1 <v>\n" inline with a single
    // capacity check, instead of two function calls (putUint +
    // putByte) with a check each. Same bytes out, less call overhead
    // per run on the case that holds most of the entry's CPU time.
    if (pos + 6 > cap) grow(6);
    out[pos++] = 49; // '1'
    out[pos++] = 32; // ' '
    if (cur < 10) {
      out[pos++] = 48 + cur;
    } else if (cur < 100) {
      out[pos++] = PAIRS[cur * 2];
      out[pos++] = PAIRS[cur * 2 + 1];
    } else {
      out[pos++] = 48 + ((cur / 100) | 0);
      const r = cur % 100;
      out[pos++] = PAIRS[r * 2];
      out[pos++] = PAIRS[r * 2 + 1];
    }
    out[pos++] = 10; // LF
  }
  i = j;
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(outputDir + "/" + caseId + ".out", out.subarray(0, pos));
