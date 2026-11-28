# Diff two texts faster

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/OhhRayy/diff-speed-fast/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/OhhRayy/diff-speed-fast/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

Entry for the [make.fun](https://make.fun/bounty/diff-speed-01-run-20261126) bounty
**"Diff two texts faster, 27 November 2026"** ($100 in USDC): a faster drop-in for
makefun-diff 1.0.0 that returns byte-identical answers on every case.

## How it is faster

The house baseline builds a linked list of path objects for every Myers
`(d, k)` step — millions of allocations — and compares line strings. This entry
instead:

- interns every line to a small integer id once (a bare last line gets the
  negated id, so a line's identity still includes whether it ends with `\n`),
- runs Myers over `Int32Array` V-rows (one row per edit depth, kept for
  backtracking), with the reference's exact tie-break (deletion wins over
  insertion),
- backtracks using only the V values — the move at each step is re-derived from
  the same tie-break, so the recovered script is exactly the forward greedy's
  own, with no line comparison at all while walking back.

On the kit's practice set it answers byte-identically to makefun-diff 1.0.0 on
all 4 cases, at roughly 3.1–3.7x the baseline's speed.

## Layout

- `solve.js` — dependency-free ES module; `run(input)` returns makefun-diff's
  patch of `{ old, new }` as one string.
- `main.ts` — the harness driver: reads `/input/cases.json`, answers each case
  with `run`, writes `/output/answers.json`.

## License

MIT — see [LICENSE](LICENSE).
