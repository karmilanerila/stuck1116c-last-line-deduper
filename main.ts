// Last-Line Deduper: keep each distinct line at its last occurrence.
// Reads the single file in /input, writes /output/<id>.out byte-exactly.
//
// One backward pass over a private copy of the input. Kept lines are
// compacted in place towards the end of the same buffer (the write cursor
// never passes the read cursor), so no output allocation is needed.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

export function dedup(buf: Buffer): Buffer {
  const n = buf.length;
  const b = new Uint8Array(buf.buffer, buf.byteOffset, n);

  // Lines of length 0, 1 and 2 are tracked in a flat bitmap:
  // index 0 = empty line, 1+b0 = one byte, 257 + b0*256 + b1 = two bytes.
  const shortSeen = new Uint8Array(257 + 65536);

  // Open-addressing table, two interleaved uint32 words per slot.
  // Lines of 3..6 bytes pack exactly: word0 = first four bytes
  // little-endian, word1 = remaining bytes plus length in the top byte
  // (never zero, so a zero word1 marks an empty slot). Lines of >=7 bytes
  // store word0 = a whole-line hash and word1 = top bit set plus
  // (destination start + 1): the kept copy's address, which compaction
  // never overwrites because later writes only move below it. Hash hits
  // are verified byte for byte, so collisions cannot merge distinct lines.
  // Unique lines of >=3 bytes occupy at least 4 input bytes each and there
  // are at most 2,000,000 lines, so this cap keeps the load under 75%.
  let cap = 1024;
  while (cap < n / 3 && cap < 4194304) cap <<= 1;
  const table = new Uint32Array(cap * 2);
  const mask = cap - 1;

  let end = n; // one past the LF ending the current line
  let write = n; // kept bytes live in b[write..n]
  while (end > 0) {
    let start = end - 1;
    while (start > 0 && b[start - 1] !== 10) start--;
    const len = end - 1 - start;
    let fresh: boolean;
    if (len <= 2) {
      const idx =
        len === 0 ? 0 : len === 1 ? 1 + b[start] : 257 + b[start] * 256 + b[start + 1];
      fresh = shortSeen[idx] === 0;
      shortSeen[idx] = 1;
    } else if (len <= 6) {
      const w0 =
        (b[start] |
          (b[start + 1] << 8) |
          (b[start + 2] << 16) |
          ((len > 3 ? b[start + 3] : 0) << 24)) >>>
        0;
      const w1 =
        ((len > 4 ? b[start + 4] : 0) | ((len > 5 ? b[start + 5] : 0) << 8) | (len << 24)) >>>
        0;
      let h = Math.imul(w0 ^ w1, 0x9e3779b1);
      h ^= h >>> 15;
      let slot = h & mask;
      fresh = true;
      for (;;) {
        const i = slot * 2;
        const e1 = table[i + 1];
        if (e1 === 0) {
          table[i] = w0;
          table[i + 1] = w1;
          break;
        }
        if (e1 === w1 && table[i] === w0) {
          fresh = false;
          break;
        }
        slot = (slot + 1) & mask;
      }
    } else {
      // Hash every byte in 4-byte words (spread-sampled past 1024 bytes
      // so one huge line stays cheap); fmix32 finalizer. Sampling only
      // the ends clusters badly on structured lines that share a prefix
      // and suffix, so the middle bytes must count too.
      let h = len;
      if (len <= 1024) {
        let p = start;
        const lim = end - 5;
        while (p <= lim) {
          h = Math.imul(
            h ^ (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)),
            0x9e3779b1,
          );
          p += 4;
        }
        h ^= b[end - 5] | (b[end - 4] << 8) | (b[end - 3] << 16) | (b[end - 2] << 24);
      } else {
        const step = ((len - 4) / 15) | 0;
        for (let k = 0; k < 16; k++) {
          const p = Math.min(start + k * step, end - 5);
          h = Math.imul(
            h ^ (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)),
            0x9e3779b1,
          );
        }
      }
      h ^= h >>> 16;
      h = Math.imul(h, 0x85ebca6b);
      h ^= h >>> 13;
      h = Math.imul(h, 0xc2b2ae35);
      h ^= h >>> 16;
      const hash = h >>> 0;
      let slot = hash & mask;
      fresh = true;
      for (;;) {
        const i = slot * 2;
        const e1 = table[i + 1];
        if (e1 === 0) {
          // Destination of the copy the compaction below is about to write.
          table[i] = hash;
          table[i + 1] = 0x80000000 + (write - len - 1) + 1;
          break;
        }
        if (e1 >= 0x80000000 && table[i] === hash) {
          const dest = (e1 & 0x7fffffff) - 1;
          let same = b[dest + len] === 10;
          for (let j = 0; same && j < len; j++) {
            if (b[dest + j] !== b[start + j]) same = false;
          }
          if (same) {
            fresh = false;
            break;
          }
        }
        slot = (slot + 1) & mask;
      }
    }
    if (fresh) {
      write -= len + 1;
      // Copy backwards: destination may overlap the source from above.
      for (let i = len; i >= 0; i--) b[write + i] = b[start + i];
    }
    end = start;
  }
  return buf.subarray(write, n);
}

function paths(): [string, string] {
  try {
    const names = readdirSync("/input");
    if (names.length > 0) {
      const name = names[0];
      return ["/input/" + name, "/output/" + name.replace(/\.in$/, ".out")];
    }
  } catch {}
  // Local testing fallback: explicit argv paths.
  return [process.argv[2], process.argv[3]];
}

if (process.argv[1] && process.argv[1].endsWith("main.ts")) {
  const [inPath, outPath] = paths();
  writeFileSync(outPath, dedup(readFileSync(inPath)));
}
