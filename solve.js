// Faster drop-in for makefun-diff 1.0.0 (MIT, written from the rule in RULES.txt / the
// house baseline's vendor/makefun-diff/index.js header; no code copied from it).
//
// Same answer, byte for byte: lines are cut after every "\n" (a "\r" is part of its
// line, a last line with no "\n" is a line too); the common prefix is kept, then the
// common suffix of what is left; between them Myers's greedy search, keeping on each
// diagonal the path reaching furthest into the old text, deletion winning a tie with
// insertion, never moving past either text's end, pruning no edge diagonal, following
// every run of equal lines as far as it goes; the first path to reach both ends is
// the script. The patch is makefun-diff/1 with 3 kept lines of context per change run
// and runs at most 6 kept lines apart sharing a hunk; a line with no trailing newline
// is written with one and followed by "%".
//
// Speed: the house baseline builds a linked list of path objects per (d, k) step
// (millions of allocations) and compares line strings. This module instead interns
// every line to a small integer id once (a bare last line gets the negated id, so a
// line's identity still includes whether it ends with "\n"), runs Myers over
// Int32Array V-rows (one row per d, kept for backtracking), and backtracks using only
// the V values -- the move at each step is re-derived from the same tie-break, so the
// recovered script is exactly the forward greedy's, with no line comparison at all
// while walking back.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldText = input.old;
  const newText = input.new;

  // Lines, without their "\n": parts[i] is line i's content, and only the last line
  // of a text may lack its newline.
  const ap = oldText.split('\n');
  const bp = newText.split('\n');
  return runParts(ap, bp);
}

// (split out so the line/ bare bookkeeping stays in one place)
function runParts(ap, bp) {
  const aLast = ap.length - 1;
  const bLast = bp.length - 1;
  const n = ap[aLast] === '' ? aLast : aLast + 1;
  const m = bp[bLast] === '' ? bLast : bLast + 1;
  const aBare = ap[aLast] !== '';
  const bBare = bp[bLast] !== '';

  // Intern each distinct line content once; a line's id is its content's id, negated
  // for a bare last line, so equal ids mean equal lines, newline included.
  const intern = new Map();
  let nextId = 1;
  const aIds = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const s = ap[i];
    let id = intern.get(s);
    if (id === undefined) { id = nextId++; intern.set(s, id); }
    aIds[i] = (i === n - 1 && aBare) ? -id : id;
  }
  const bIds = new Int32Array(m);
  for (let j = 0; j < m; j++) {
    const s = bp[j];
    let id = intern.get(s);
    if (id === undefined) { id = nextId++; intern.set(s, id); }
    bIds[j] = (j === m - 1 && bBare) ? -id : id;
  }

  // Common prefix, then common suffix of what is left.
  let prefix = 0;
  const pLim = n < m ? n : m;
  while (prefix < pLim && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  const remN = n - prefix;
  const remM = m - prefix;
  const sLim = remN < remM ? remN : remM;
  while (suffix < sLim && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;

  const N = n - prefix - suffix;
  const M = m - prefix - suffix;

  // The middle's runs, in order, as [kind, count] with adjacent kinds merged.
  const midRuns = myersRuns(aIds, bIds, prefix, N, M);

  const runs = [];
  const pushRun = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  };
  pushRun(KEEP, prefix);
  for (let i = 0; i < midRuns.length; i++) pushRun(midRuns[i][0], midRuns[i][1]);
  pushRun(KEEP, suffix);

  // The change runs: each a stretch of deletions and insertions between two kept
  // lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < runs.length; i++) {
    const kind = runs[i][0];
    const count = runs[i][1];
    if (kind === KEEP) { o += count; p += count; continue; }
    let c = changes[changes.length - 1];
    if (c === undefined || c[0] + c[2] !== o || c[1] + c[3] !== p) {
      c = [o, p, 0, 0];
      changes.push(c);
    }
    if (kind === DELETE) { c[2] += count; o += count; deleted += count; }
    else { c[3] += count; p += count; inserted += count; }
  }

  // The hunks: change runs at most 2 * 3 kept lines apart share one.
  const hunks = [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c[0] - (prev[0] + prev[2]) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (let hi = 0; hi < hunks.length; hi++) {
    const h = hunks[hi];
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = first[0] - 3 > 0 ? first[0] - 3 : 0;
    const newStart = first[1] - (first[0] - oldStart);
    const after = n - (last[0] + last[2]) < 3 ? n - (last[0] + last[2]) : 3;
    const oldEnd = last[0] + last[2] + after;
    const newEnd = last[1] + last[3] + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (let ci = 0; ci < h.length; ci++) {
      const c = h[ci];
      for (; at < c[0]; at++) out.push(keepLine(ap, at, n, aBare));
      for (let i = 0; i < c[2]; i++) out.push(delLine(ap, c[0] + i, n, aBare));
      for (let i = 0; i < c[3]; i++) out.push(insLine(bp, c[1] + i, m, bBare));
      at = c[0] + c[2];
    }
    for (; at < oldEnd; at++) out.push(keepLine(ap, at, n, aBare));
  }
  return out.join('');
}

// A line as the patch writes it: its op, the line, a newline, and "%" on a line of
// its own when the line had none.
function keepLine(ap, i, n, aBare) {
  return (i === n - 1 && aBare) ? `=${ap[i]}\n%\n` : `=${ap[i]}\n`;
}
function delLine(ap, i, n, aBare) {
  return (i === n - 1 && aBare) ? `-${ap[i]}\n%\n` : `-${ap[i]}\n`;
}
function insLine(bp, j, m, bBare) {
  return (j === m - 1 && bBare) ? `+${bp[j]}\n%\n` : `+${bp[j]}\n`;
}

/**
 * The middle's edit runs, in order, between the already-trimmed prefix and suffix:
 * aIds/bIds are the whole texts' line ids, the middle is aIds[off .. off+N) against
 * bIds[off .. off+M). Returns [kind, count] pairs (KEEP = 0, DELETE = 1, INSERT = 2).
 */
function myersRuns(aIds, bIds, off, N, M) {
  if (N === 0 && M === 0) return [];
  if (N === 0) return [[INSERT, M]];
  if (M === 0) return [[DELETE, N]];
  const A = aIds.subarray(off, off + N);
  const B = bIds.subarray(off, off + M);

  // Forward greedy: rows[d] is the V array after d edits, indexed by k + d; a value
  // is the old lines consumed (x, a count) after that depth's snake, -1 when no path
  // reached the diagonal. Kept for the walk back.
  const rows = [];
  let x = 0;
  while (x < N && x < M && A[x] === B[x]) x++;
  const row0 = new Int32Array(1);
  row0[0] = x;
  rows.push(row0);
  let dFinal = 0;
  let kFinal = 0;
  if (x !== N || x !== M) {
    outer:
    for (let d = 1; d <= N + M; d++) {
      const prev = rows[d - 1];
      const cur = new Int32Array(2 * d + 1);
      rows.push(cur);
      const prevHi = 2 * d - 2;
      for (let k = -d, ci = 0; k <= d; k += 2, ci += 2) {
        // Previous depth's diagonals k-1 (at index ci-2) and k+1 (at index ci).
        const pvDel = ci >= 2 ? prev[ci - 2] : -1;
        const pvIns = ci <= prevHi ? prev[ci] : -1;
        const xDel = (pvDel >= 0 && pvDel < N) ? pvDel + 1 : -1;
        const xIns = (pvIns >= 0 && pvIns - k <= M) ? pvIns : -1;
        if (xDel < 0 && xIns < 0) { cur[ci] = -1; continue; }
        // Deletion wins a tie, exactly as the reference does.
        let xx = xDel >= xIns ? xDel : xIns;
        let yy = xx - k;
        while (xx < N && yy < M && A[xx] === B[yy]) { xx++; yy++; }
        cur[ci] = xx;
        if (xx === N && yy === M) { dFinal = d; kFinal = k; break outer; }
      }
    }
  }

  // Walk back from (dFinal, kFinal): at each step the move is re-derived from the
  // same tie-break (deletion when its x reaches at least the insertion's), so the
  // recovered script is the forward greedy's own; the snake between the move and the
  // stored point is x - x0 lines long, no comparison needed.
  const rev = [];
  let d = dFinal;
  let k = kFinal;
  x = rows[d][k + d];
  while (d > 0) {
    const prev = rows[d - 1];
    const pvDel = prev[k + d - 2];
    const pvIns = prev[k + d];
    const xDel = (pvDel >= 0 && pvDel < N) ? pvDel + 1 : -1;
    const xIns = (pvIns >= 0 && pvIns - k <= M) ? pvIns : -1;
    let kind;
    let x0;
    if (xDel >= xIns) { kind = DELETE; x0 = xDel; } else { kind = INSERT; x0 = xIns; }
    const keep = x - x0;
    if (keep > 0) rev.push([KEEP, keep]);
    rev.push([kind, 1]);
    if (kind === DELETE) {
      x = pvDel;
      k = k - 1;
    } else {
      // Insertion: x becomes the predecessor's post-snake x (pvIns, the post-move x).
      x = pvIns;
      k = k + 1;
    }
    d = d - 1;
  }
  if (x > 0) rev.push([KEEP, x]);

  // Reverse, merging adjacent runs of one kind (the reference's addToPath merges
  // consecutive same-kind moves the same way).
  const runs = [];
  for (let i = rev.length - 1; i >= 0; i--) {
    const kind = rev[i][0];
    const count = rev[i][1];
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  }
  return runs;
}
