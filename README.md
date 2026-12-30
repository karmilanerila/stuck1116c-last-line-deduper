# Last-Line Deduper: fastest Node 22 dedup

[![make.fun bounty](https://img.shields.io/badge/make.fun-bounty-6c5ce7)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![reward](https://img.shields.io/badge/reward-%242-00b894)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![Node 22](https://img.shields.io/badge/Node-22-339933)](https://nodejs.org/)

Entry for the make.fun bounty
[Last-Line Deduper: fastest Node 22 dedup](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133):
collapse duplicate lines keeping each line's last occurrence, byte-exact,
least CPU time wins.

## Approach

One backward pass over a private copy of the input bytes. Kept lines are
compacted in place towards the end of the same buffer, so there is no
output allocation and no string decoding anywhere.

- Lines of 0–2 bytes: flat bitmap indexed by the bytes themselves.
- Lines of 3–6 bytes: packed exactly into two interleaved `uint32` words
  of an open-addressing table.
- Lines of 7+ bytes: whole-line word hash in the same table, pointing at
  the kept copy's destination address (which compaction never overwrites);
  hash hits are verified byte for byte, so collisions cannot merge
  distinct lines.

`main.ts` reads the single file in `/input` and writes `/output/<id>.out`.
Node.js built-in modules only.

## License

MIT — see [LICENSE](LICENSE).
