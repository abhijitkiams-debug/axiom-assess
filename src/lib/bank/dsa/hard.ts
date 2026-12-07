// Hard DSA templates (specs/features/dsa-lld-bank). Answers computed here; each draft's `py` prints the same answer.
import type { Rng } from "../rng";
import type { DsaDraft, DsaFamily } from "./types";

type Edge = [string, string];
type WEdge = [string, string, number];

const LABELS = "ABCDEFGH";
const pyList = (a: number[]) => `[${a.join(", ")}]`;
const q = (s: string) => JSON.stringify(s);
const code = (lang: string, body: string) => "```" + lang + "\n" + body.trim() + "\n```";
const sig = (id: string, x: unknown) => `${id}:${JSON.stringify(x)}`;
const and = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
/** Retries a rare-success subtype in place, so the family keeps its subtype mix. */
function retry<T>(f: () => T): T {
  for (let i = 0; ; i++) {
    try { return f(); } catch (e) { if (i >= 100) throw e; }
  }
}

/** First 3 distinct numeric distractors: computed candidates first, then near misses. */
function nums(correct: number, cands: number[], min = 0): string[] {
  const out: number[] = [];
  for (const c of [...cands, correct + 1, correct - 1, correct + 2, correct - 2, correct + 3, correct + 4])
    if (Number.isInteger(c) && c >= min && c !== correct && !out.includes(c)) out.push(c);
  return out.slice(0, 3).map(String);
}
/** Distinct string distractors; throws (retry) if fewer than 3. */
function strs(correct: string, cands: string[]): string[] {
  const out = [...new Set(cands)].filter((c) => c !== correct);
  if (out.length < 3) throw new Error("not enough distractors");
  return out.slice(0, 3);
}
function draft(id: string, topic: string, x: unknown, d: Omit<DsaDraft, "tags" | "signature">): DsaDraft {
  return { ...d, tags: ["dsa", topic], signature: sig(id, x) };
}

/** Random DAG: n labelled nodes in a random topological order, m forward edges, sorted for display. */
function randomDag(r: Rng, n: number, m: number): { nodes: string[]; edges: Edge[] } {
  const nodes = LABELS.slice(0, n).split("");
  const order = r.shuffle(nodes);
  const pairs: Edge[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([order[i], order[j]]);
  const edges = r.sample(pairs, m).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
  return { nodes, edges };
}
const edgeText = (e: Edge[]) => e.map(([u, v]) => `${u} -> ${v}`).join(", ");
const pyEdges = (e: Edge[]) => `[${e.map(([u, v]) => `(${q(u)}, ${q(v)})`).join(", ")}]`;
const pyWEdges = (e: WEdge[]) => `[${e.map(([u, v, w]) => `(${q(u)}, ${q(v)}, ${w})`).join(", ")}]`;
const wEdgeText = (e: WEdge[]) => e.map(([u, v, w]) => `${u}->${v} (${w})`).join(", ");

/** Path from s to t (inclusive) following directed edges, or null. */
function pathTo(edges: Edge[], s: string, t: string): string[] | null {
  const prev = new Map<string, string>([[s, ""]]);
  const queue = [s];
  while (queue.length) {
    const x = queue.shift()!;
    if (x === t) {
      const p = [t];
      while (prev.get(p[0])) p.unshift(prev.get(p[0])!);
      return p;
    }
    for (const [u, v] of edges) if (u === x && !prev.has(v)) { prev.set(v, x); queue.push(v); }
  }
  return null;
}

/** All simple paths s -> t with their costs. */
function allPaths(edges: WEdge[], s: string, t: string): { path: string[]; cost: number }[] {
  const out: { path: string[]; cost: number }[] = [];
  const go = (path: string[], cost: number) => {
    const x = path[path.length - 1];
    if (x === t) { out.push({ path, cost }); return; }
    for (const [u, v, w] of edges) if (u === x && !path.includes(v)) go([...path, v], cost + w);
  };
  go([s], 0);
  return out.sort((a, b) => a.cost - b.cost);
}

// ---------------------------------------------------------------- dynamic programming

const coinChange: DsaFamily = {
  id: "coin-change-dp",
  make(r) {
    const wantWays = r.bool(0.35);
    return retry(() => {
    const coins = [1, ...r.sample([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], r.int(2, 3))].sort((a, b) => a - b);
    const t = r.int(8, 30);
    const cs = and(coins.map(String));
    if (wantWays) {
      // number of ways: combinations vs ordered sequences
      const ways = Array(t + 1).fill(0); ways[0] = 1;
      for (const c of coins) for (let x = c; x <= t; x++) ways[x] += ways[x - c];
      const ord = Array(t + 1).fill(0); ord[0] = 1;
      for (let x = 1; x <= t; x++) for (const c of coins) if (c <= x) ord[x] += ord[x - c];
      if (ways[t] < 2 || ways[t] > 60) throw new Error("dull");
      return draft("coin-change-ways", "dynamic-programming", { coins, t }, {
        stem: `Coins of value ${cs} are available in unlimited supply. In how many different ways can you make exactly ${t}, if the order of the coins does not matter (1 + 2 and 2 + 1 are the same way)?`,
        correct: String(ways[t]),
        distractors: nums(ways[t], [ord[t]], 1),
        explanation: `Looping over coins in the outer loop and amounts in the inner loop counts each combination once, giving ${ways[t]}. Swapping the loops counts ordered sequences instead (${ord[t]}).`,
        py: `coins = ${pyList(coins)}\nt = ${t}\nways = [1] + [0] * t\nfor c in coins:\n    for x in range(c, t + 1):\n        ways[x] += ways[x - c]\nprint(ways[t])`,
      });
    }
    const dp = Array(t + 1).fill(Infinity); const pick = Array(t + 1).fill(0); dp[0] = 0;
    for (let x = 1; x <= t; x++) for (const c of coins) if (c <= x && dp[x - c] + 1 < dp[x]) { dp[x] = dp[x - c] + 1; pick[x] = c; }
    let g = 0; const gp: number[] = [];
    for (let x = t, i = coins.length - 1; x > 0;) { if (coins[i] <= x) { x -= coins[i]; g++; gp.push(coins[i]); } else i--; }
    if (g <= dp[t]) throw new Error("greedy is optimal");
    const best: number[] = [];
    for (let x = t; x > 0; x -= pick[x]) best.push(pick[x]);
    best.sort((a, b) => b - a);
    return draft("coin-change-dp", "dynamic-programming", { coins, t }, {
      stem: `Coins of value ${cs} are available in unlimited supply. Using dynamic programming, what is the minimum number of coins needed to make exactly ${t}?`,
      correct: String(dp[t]),
      distractors: nums(dp[t], [g], 1),
      explanation: `${best.join(" + ")} = ${t} uses ${dp[t]} coins. Greedy, always taking the largest coin that fits (${gp.join(" + ")}), uses ${g}.`,
      py: `coins = ${pyList(coins)}\nt = ${t}\ndp = [0] + [10**9] * t\nfor x in range(1, t + 1):\n    for c in coins:\n        if c <= x:\n            dp[x] = min(dp[x], dp[x - c] + 1)\nprint(dp[t])`,
    });
    });
  },
};

const knapsack: DsaFamily = {
  id: "knapsack-01",
  make(r) {
    const n = r.int(4, 5);
    const items = Array.from({ length: n }, () => [r.int(1, 8), r.int(2, 20)] as [number, number]);
    const tw = sum(items.map((i) => i[0]));
    const cap = r.int(Math.max(...items.map((i) => i[0])), tw - 1);
    let opt = 0, bestMask = 0;
    for (let m = 0; m < 1 << n; m++) {
      let w = 0, v = 0;
      items.forEach(([iw, iv], i) => { if (m >> i & 1) { w += iw; v += iv; } });
      if (w <= cap && v > opt) { opt = v; bestMask = m; }
    }
    const greedy = (order: number[]) => { let w = 0, v = 0; for (const i of order) if (w + items[i][0] <= cap) { w += items[i][0]; v += items[i][1]; } return v; };
    const idx = items.map((_, i) => i);
    const ratio = greedy([...idx].sort((a, b) => items[b][1] / items[b][0] - items[a][1] / items[a][0] || a - b));
    const byValue = greedy([...idx].sort((a, b) => items[b][1] - items[a][1] || a - b));
    const unb = Array(cap + 1).fill(0);
    for (let c = 1; c <= cap; c++) for (const [w, v] of items) if (w <= c) unb[c] = Math.max(unb[c], unb[c - w] + v);
    if (ratio >= opt) throw new Error("greedy is optimal");
    const fmt = (i: number) => `(${items[i][0]}, ${items[i][1]})`;
    const chosen = idx.filter((i) => bestMask >> i & 1);
    return draft("knapsack-01", "dynamic-programming", { items, cap }, {
      stem: `Items are given as (weight, value): ${idx.map(fmt).join(", ")}. A bag holds a total weight of at most ${cap}, and each item can be taken at most once. What is the maximum total value?`,
      correct: String(opt),
      distractors: nums(opt, [ratio, byValue, unb[cap]], 1),
      explanation: `Taking ${and(chosen.map(fmt))} gives weight ${sum(chosen.map((i) => items[i][0]))} and value ${opt}. Greedy by best value-per-weight only reaches ${ratio}.`,
      py: `items = [${idx.map(fmt).join(", ")}]\ncap = ${cap}\ndp = [0] * (cap + 1)\nfor w, v in items:\n    for c in range(cap, w - 1, -1):\n        dp[c] = max(dp[c], dp[c - w] + v)\nprint(dp[cap])`,
    });
  },
};

const gridPaths: DsaFamily = {
  id: "grid-paths",
  make(r) {
    const R = r.int(3, 5), C = r.int(3, 5);
    const g = Array.from({ length: R }, () => Array(C).fill("."));
    const cells: [number, number][] = [];
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) if ((i || j) && (i !== R - 1 || j !== C - 1)) cells.push([i, j]);
    for (const [i, j] of r.sample(cells, r.int(1, 4))) g[i][j] = "#";
    const dp = Array.from({ length: R }, () => Array(C).fill(0));
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      if (g[i][j] === "#") continue;
      dp[i][j] = i === 0 && j === 0 ? 1 : (i ? dp[i - 1][j] : 0) + (j ? dp[i][j - 1] : 0);
    }
    const ans = dp[R - 1][C - 1];
    if (ans < 2) throw new Error("dull");
    let free = 1;
    for (let k = 1; k < R; k++) free = (free * (C - 1 + k)) / k;
    const rows = g.map((row) => row.join(""));
    return draft("grid-paths", "dynamic-programming", rows, {
      stem: `A robot starts at the top-left cell of this grid and must reach the bottom-right cell, moving only right or down. '#' cells are blocked. How many different paths are there?\n${code("text", rows.join("\n"))}`,
      correct: String(ans),
      distractors: nums(ans, [free, ans + R - 1], 1),
      explanation: `Each open cell's count is the sum of the counts from the cell above and the cell to the left, with blocked cells at 0; the bottom-right cell ends at ${ans}. Without the blocks there would be ${free} paths.`,
      py: `grid = [${rows.map(q).join(", ")}]\nR, C = len(grid), len(grid[0])\ndp = [[0] * C for _ in range(R)]\nfor i in range(R):\n    for j in range(C):\n        if grid[i][j] == "#":\n            continue\n        if i == 0 and j == 0:\n            dp[i][j] = 1\n        else:\n            dp[i][j] = (dp[i - 1][j] if i else 0) + (dp[i][j - 1] if j else 0)\nprint(dp[R - 1][C - 1])`,
    });
  },
};

function lcsLen(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return dp[a.length][b.length];
}
const randWord = (r: Rng, abc: string, lo: number, hi: number) => Array.from({ length: r.int(lo, hi) }, () => r.pick(abc.split(""))).join("");

const sequenceDp: DsaFamily = {
  id: "sequence-dp",
  make(r) {
    const kind = r.pick(["lcs", "edit", "lis"] as const);
    if (kind === "lcs") {
      const a = randWord(r, "ABCD", 5, 7), b = randWord(r, "ABCD", 5, 7);
      const ans = lcsLen(a, b);
      let j = 0, greedy = 0;
      for (const ch of a) { const k = b.indexOf(ch, j); if (k >= 0) { greedy++; j = k + 1; } }
      let common = 0;
      for (const ch of "ABCD") common += Math.min(a.split(ch).length - 1, b.split(ch).length - 1);
      const snippet = `def lcs(a, b):\n    dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]\n    for i in range(1, len(a) + 1):\n        for j in range(1, len(b) + 1):\n            if a[i - 1] == b[j - 1]:\n                dp[i][j] = dp[i - 1][j - 1] + 1\n            else:\n                dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])\n    return dp[len(a)][len(b)]\n\nprint(lcs(${q(a)}, ${q(b)}))`;
      return draft("sequence-dp-lcs", "dynamic-programming", { a, b }, {
        stem: `What does this print?\n${code("python", snippet)}`,
        correct: String(ans),
        distractors: nums(ans, [greedy, common], 0),
        explanation: `The table computes the longest common subsequence of the two strings, which has length ${ans}.${greedy !== ans ? ` Matching each letter of the first string at its earliest spot in the second gives only ${greedy}.` : ""}`,
        py: snippet,
      });
    }
    if (kind === "edit") {
      const a = randWord(r, "abcde", 4, 6), b = randWord(r, "abcde", 4, 6);
      const m = a.length, n = b.length;
      const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
      for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++)
        dp[i][j] = !i || !j ? i + j : a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      const ans = dp[m][n];
      let mism = Math.abs(m - n);
      for (let i = 0; i < Math.min(m, n); i++) if (a[i] !== b[i]) mism++;
      const snippet = `def ed(a, b):\n    m, n = len(a), len(b)\n    dp = [[0] * (n + 1) for _ in range(m + 1)]\n    for i in range(m + 1):\n        for j in range(n + 1):\n            if i == 0 or j == 0:\n                dp[i][j] = i + j\n            elif a[i - 1] == b[j - 1]:\n                dp[i][j] = dp[i - 1][j - 1]\n            else:\n                dp[i][j] = 1 + min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])\n    return dp[m][n]\n\nprint(ed(${q(a)}, ${q(b)}))`;
      return draft("sequence-dp-edit", "dynamic-programming", { a, b }, {
        stem: `What does this print?\n${code("python", snippet)}`,
        correct: String(ans),
        distractors: nums(ans, [m + n - 2 * lcsLen(a, b), mism], 0),
        explanation: `ed is the edit distance (insert, delete or replace one character per step), and "${a}" becomes "${b}" in ${ans} steps.${m + n - 2 * lcsLen(a, b) !== ans ? ` With only inserts and deletes it would take ${m + n - 2 * lcsLen(a, b)}.` : ""}`,
        py: snippet,
      });
    }
    const a = r.sample(Array.from({ length: 20 }, (_, i) => i + 1), r.int(7, 8));
    const best = a.map(() => 1);
    for (let i = 0; i < a.length; i++) for (let j = 0; j < i; j++) if (a[j] < a[i]) best[i] = Math.max(best[i], best[j] + 1);
    const ans = Math.max(...best);
    let greedy = 1, last = a[0];
    for (const x of a.slice(1)) if (x > last) { greedy++; last = x; }
    let run = 1, cur = 1;
    for (let i = 1; i < a.length; i++) { cur = a[i] > a[i - 1] ? cur + 1 : 1; run = Math.max(run, cur); }
    const snippet = `def lis(a):\n    best = [1] * len(a)\n    for i in range(len(a)):\n        for j in range(i):\n            if a[j] < a[i]:\n                best[i] = max(best[i], best[j] + 1)\n    return max(best)\n\nprint(lis(${pyList(a)}))`;
    return draft("sequence-dp-lis", "dynamic-programming", a, {
      stem: `What does this print?\n${code("python", snippet)}`,
      correct: String(ans),
      distractors: nums(ans, [greedy, run], 1),
      explanation: `best[i] is the longest strictly increasing subsequence ending at a[i], and the largest is ${ans}. Greedily extending from the first element gives ${greedy}, and the longest contiguous increasing run is ${run}.`,
      py: snippet,
    });
  },
};

// ---------------------------------------------------------------- shortest paths

function randomWGraph(r: Rng, n: number, m: number): WEdge[] {
  const nodes = LABELS.slice(0, n).split("");
  const pairs: Edge[] = [];
  for (const u of nodes) for (const v of nodes) if (u !== v && v !== "A" && u !== nodes[n - 1]) pairs.push([u, v]);
  return r.sample(pairs, m).map(([u, v]) => [u, v, r.int(1, 9)] as WEdge).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
}

const dijkstra: DsaFamily = {
  id: "dijkstra-distance",
  make(r) {
    const n = r.int(5, 6);
    const t = LABELS[n - 1];
    const edges = randomWGraph(r, n, r.int(n + 2, n + 4));
    const paths = allPaths(edges, "A", t);
    const costs = [...new Set(paths.map((p) => p.cost))];
    if (costs.length < 4) throw new Error("too few routes");
    const best = paths[0];
    const hops = Math.min(...paths.map((p) => p.path.length));
    const fewHops = Math.min(...paths.filter((p) => p.path.length === hops).map((p) => p.cost));
    const ans = best.cost;
    const legs = best.path.slice(1).map((v, i) => edges.find(([a, b]) => a === best.path[i] && b === v)![2]);
    return draft("dijkstra-distance", "shortest-path", edges, {
      stem: `A directed graph has these weighted edges: ${wEdgeText(edges)}. What is the shortest distance from A to ${t}?`,
      correct: String(ans),
      distractors: nums(ans, [fewHops, ...costs.slice(1)], 1),
      explanation: `The shortest path is ${best.path.join("->")} with cost ${legs.join(" + ")} = ${ans}.${fewHops !== ans ? ` The route with the fewest edges costs ${fewHops}.` : ` The next-best route costs ${costs[1]}.`}`,
      py: `import heapq\nedges = ${pyWEdges(edges)}\ng = {}\nfor u, v, w in edges:\n    g.setdefault(u, []).append((v, w))\ndist = {"A": 0}\npq = [(0, "A")]\nwhile pq:\n    d, u = heapq.heappop(pq)\n    if d > dist[u]:\n        continue\n    for v, w in g.get(u, []):\n        if d + w < dist.get(v, 10**9):\n            dist[v] = d + w\n            heapq.heappush(pq, (d + w, v))\nprint(dist[${q(t)}])`,
    });
  },
};

const bellmanFord: DsaFamily = {
  id: "bellman-ford-negative",
  make(r) {
    const n = r.int(5, 6);
    const nodes = LABELS.slice(0, n).split("");
    // topological order: A first, target last, middle labels shuffled; edges only go forward, so no cycles
    const order = ["A", ...r.shuffle(nodes.slice(1, -1)), nodes[n - 1]];
    const t = nodes[n - 1];
    const pairs: Edge[] = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (i || j !== n - 1) pairs.push([order[i], order[j]]);
    const edges: WEdge[] = r.sample(pairs, r.int(n + 1, n + 3)).map(([u, v]) => [u, v, r.int(1, 9)] as WEdge);
    const neg = r.pick(edges.filter(([u]) => u !== "A"));
    if (!neg) throw new Error("no inner edge");
    neg[2] = -r.int(1, 6);
    edges.sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
    const paths = allPaths(edges, "A", t);
    if (!paths.length) throw new Error("unreachable");
    const ans = paths[0].cost;
    // Dijkstra that never updates a finalized node
    const dist = new Map<string, number>([["A", 0]]);
    const done = new Set<string>();
    const pq: [number, string][] = [[0, "A"]];
    while (pq.length) {
      pq.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
      const [d, u] = pq.shift()!;
      if (done.has(u)) continue;
      done.add(u);
      for (const [a, v, w] of edges) if (a === u && !done.has(v) && d + w < (dist.get(v) ?? Infinity)) { dist.set(v, d + w); pq.push([d + w, v]); }
    }
    const dj = dist.get(t)!;
    if (dj === ans) throw new Error("dijkstra happens to be right");
    const noNeg = allPaths(edges.filter((e) => e !== neg), "A", t)[0]?.cost ?? -999;
    const costs = [...new Set(paths.map((p) => p.cost))];
    return draft("bellman-ford-negative", "shortest-path", edges, {
      stem: `A directed graph has these weighted edges (one weight is negative, and there is no negative cycle): ${wEdgeText(edges)}. What is the shortest distance from A to ${t}?`,
      correct: String(ans),
      distractors: nums(ans, [dj, noNeg, ...costs.slice(1)], -100),
      explanation: `Bellman-Ford finds ${paths[0].path.join("->")} with cost ${ans}, using the negative edge ${neg[0]}->${neg[1]}. Dijkstra, which never revisits a node once it is finalized, would report ${dj}.`,
      py: `edges = ${pyWEdges(edges)}\nnodes = ${q(nodes.join(""))}\nINF = 10**9\ndist = {x: INF for x in nodes}\ndist["A"] = 0\nfor _ in range(len(nodes) - 1):\n    for u, v, w in edges:\n        if dist[u] < INF and dist[u] + w < dist[v]:\n            dist[v] = dist[u] + w\nprint(dist[${q(t)}])`,
    });
  },
};

// ---------------------------------------------------------------- BFS / DFS

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function bfsGrid(R: number, C: number, open: (i: number, j: number) => boolean, starts: [number, number][]) {
  const d = Array.from({ length: R }, () => Array(C).fill(-1));
  const qu = starts.map(([i, j]) => { d[i][j] = 0; return [i, j]; });
  while (qu.length) {
    const [i, j] = qu.shift()!;
    for (const [di, dj] of DIRS) {
      const a = i + di, b = j + dj;
      if (a >= 0 && a < R && b >= 0 && b < C && d[a][b] < 0 && open(a, b)) { d[a][b] = d[i][j] + 1; qu.push([a, b]); }
    }
  }
  return d;
}

const gridBfs: DsaFamily = {
  id: "grid-bfs",
  make(r) {
    if (r.bool()) return retry(() => {
      const R = r.int(4, 5), C = r.int(4, 5);
      const g = Array.from({ length: R }, () => Array(C).fill("."));
      const cells: [number, number][] = [];
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) if ((i || j) && (i !== R - 1 || j !== C - 1)) cells.push([i, j]);
      for (const [i, j] of r.sample(cells, r.int(4, 8))) g[i][j] = "#";
      g[0][0] = "S"; g[R - 1][C - 1] = "E";
      const d = bfsGrid(R, C, (i, j) => g[i][j] !== "#", [[0, 0]]);
      const ans = d[R - 1][C - 1], man = R + C - 2;
      if (ans <= man) throw new Error("no detour");
      const rows = g.map((row) => row.join(""));
      return draft("grid-bfs-single", "bfs", rows, {
        stem: `In this grid you move one cell up, down, left or right per step and cannot enter '#' cells. Using BFS, what is the fewest number of steps from S to E?\n${code("text", rows.join("\n"))}`,
        correct: String(ans),
        distractors: nums(ans, [man, ans + 1, ans + 2], 1),
        explanation: `BFS reaches E after ${ans} steps. The walls force a detour, so the straight-line Manhattan distance of ${man} is not achievable.`,
        py: `from collections import deque\ngrid = [${rows.map(q).join(", ")}]\nR, C = len(grid), len(grid[0])\ndist = {(0, 0): 0}\nqu = deque([(0, 0)])\nwhile qu:\n    i, j = qu.popleft()\n    for a, b in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):\n        if 0 <= a < R and 0 <= b < C and grid[a][b] != "#" and (a, b) not in dist:\n            dist[(a, b)] = dist[(i, j)] + 1\n            qu.append((a, b))\nprint(dist[(R - 1, C - 1)])`,
      });
    });
    const R = r.int(3, 4), C = r.int(3, 5);
    const g = Array.from({ length: R }, () => Array.from({ length: C }, () => { const x = r.next(); return x < 0.18 ? 0 : x < 0.3 ? 2 : 1; }));
    const rot: [number, number][] = [];
    g.forEach((row, i) => row.forEach((v, j) => { if (v === 2) rot.push([i, j]); }));
    if (rot.length < 2 || !g.flat().includes(1)) throw new Error("dull");
    const minutes = (starts: [number, number][]) => {
      const d = bfsGrid(R, C, (i, j) => g[i][j] === 1, starts);
      let mx = 0;
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) if (g[i][j] === 1) { if (d[i][j] < 0) return -1; mx = Math.max(mx, d[i][j]); }
      return mx;
    };
    const ans = minutes(rot);
    if (ans < 1) throw new Error("unreachable fresh");
    const one = minutes([rot[0]]);
    const rows = g.map((row) => row.join(" "));
    return draft("grid-bfs-multi", "bfs", g, {
      stem: `In this grid, 2 is a rotten orange, 1 a fresh orange and 0 an empty cell. Each minute, every rotten orange rots the fresh oranges directly above, below, left and right of it. How many minutes until no fresh orange is left?\n${code("text", rows.join("\n"))}`,
      correct: String(ans),
      distractors: nums(ans, [one > 0 ? one : ans + 2, ans + 1, ans - 1], 1),
      explanation: `A multi-source BFS starts from all ${rot.length} rotten oranges at once, and the last fresh orange is reached at minute ${ans}. Spreading from only one rotten orange gives the wrong count.`,
      py: `from collections import deque\ng = [${g.map(pyList).join(", ")}]\nR, C = len(g), len(g[0])\nqu = deque((i, j, 0) for i in range(R) for j in range(C) if g[i][j] == 2)\nbest = 0\nwhile qu:\n    i, j, t = qu.popleft()\n    best = max(best, t)\n    for a, b in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):\n        if 0 <= a < R and 0 <= b < C and g[a][b] == 1:\n            g[a][b] = 2\n            qu.append((a, b, t + 1))\nprint(best)`,
    });
  },
};

const cycleEdge: DsaFamily = {
  id: "cycle-edge",
  make(r) {
    const { nodes, edges } = randomDag(r, 6, r.int(6, 7));
    const cyc: Edge[] = [], ok: Edge[] = [];
    for (const u of nodes) for (const v of nodes) {
      if (u === v || edges.some(([a, b]) => a === u && b === v)) continue;
      (pathTo(edges, v, u) ? cyc : ok).push([u, v]);
    }
    if (!cyc.length || ok.length < 3) throw new Error("dull");
    // prefer a cycle through at least 3 nodes
    const long = cyc.filter(([u, v]) => pathTo(edges, v, u)!.length >= 3);
    const [u, v] = r.pick(long.length ? long : cyc);
    const txt = (e: Edge) => `${e[0]} -> ${e[1]}`;
    const correct = txt([u, v]);
    const distractors = r.sample(ok, 3).map(txt);
    const p = pathTo(edges, v, u)!;
    return draft("cycle-edge", "dfs", { edges, add: [u, v], distractors }, {
      stem: `A directed graph has these edges: ${edgeText(edges)}. Adding which ONE of these edges creates a cycle?`,
      correct,
      distractors,
      explanation: `${v} already reaches ${u} through ${p.join(" -> ")}, so adding ${u} -> ${v} closes the cycle ${[...p, v].join(" -> ")}. For the other edges, a DFS from the new edge's end never returns to its start.`,
      py: `edges = ${pyEdges(edges)}\noptions = [${[correct, ...distractors].map(q).join(", ")}]\ng = {}\nfor u, v in edges:\n    g.setdefault(u, []).append(v)\ndef reach(s, t):\n    stack, seen = [s], set()\n    while stack:\n        x = stack.pop()\n        if x == t:\n            return True\n        if x not in seen:\n            seen.add(x)\n            stack.extend(g.get(x, []))\n    return False\nfor o in options:\n    u, v = o.split(" -> ")\n    if reach(v, u):\n        print(o)`,
    });
  },
};

// ---------------------------------------------------------------- topological order

function randomTopo(r: Rng, nodes: string[], edges: Edge[]): string[] {
  const indeg = new Map(nodes.map((x) => [x, 0]));
  for (const [, v] of edges) indeg.set(v, indeg.get(v)! + 1);
  const out: string[] = [];
  while (out.length < nodes.length) {
    const x = r.pick(nodes.filter((y) => !out.includes(y) && indeg.get(y) === 0));
    out.push(x);
    for (const [u, v] of edges) if (u === x) indeg.set(v, indeg.get(v)! - 1);
  }
  return out;
}
const isTopo = (o: string[], edges: Edge[]) => edges.every(([u, v]) => o.indexOf(u) < o.indexOf(v));

const topoInvalid: DsaFamily = {
  id: "topo-invalid-order",
  make(r) {
    const { nodes, edges } = randomDag(r, r.int(5, 6), r.int(5, 7));
    const valid = new Set<string>();
    for (let k = 0; k < 40 && valid.size < 3; k++) valid.add(randomTopo(r, nodes, edges).join(" "));
    if (valid.size < 3) throw new Error("too few orders");
    const base = r.pick([...valid]).split(" ");
    const [u, v] = r.pick(edges);
    const bad = base.map((x) => (x === u ? v : x === v ? u : x));
    if (isTopo(bad, edges)) throw new Error("still valid");
    const correct = bad.join(" ");
    const distractors = [...valid];
    return draft("topo-invalid-order", "topological-sort", { edges, correct, distractors }, {
      stem: `Courses have these prerequisites (X -> Y means X must come before Y): ${edgeText(edges)}. Which of these is NOT a valid order to take all the courses?`,
      correct,
      distractors,
      explanation: `In "${correct}", ${v} comes before ${u}, but ${u} -> ${v} requires ${u} first. The other three orders respect every edge.`,
      py: `edges = ${pyEdges(edges)}\noptions = [${[correct, ...distractors].map(q).join(", ")}]\nfor o in options:\n    pos = {c: i for i, c in enumerate(o.split())}\n    if any(pos[u] > pos[v] for u, v in edges):\n        print(o)`,
    });
  },
};

function countTopo(nodes: string[], edges: Edge[]): number {
  const n = nodes.length;
  const pre = nodes.map((x) => edges.filter(([, v]) => v === x).reduce((m, [u]) => m | (1 << nodes.indexOf(u)), 0));
  const memo = new Map<number, number>();
  const go = (mask: number): number => {
    if (mask === (1 << n) - 1) return 1;
    if (memo.has(mask)) return memo.get(mask)!;
    let c = 0;
    for (let i = 0; i < n; i++) if (!(mask >> i & 1) && (pre[i] & mask) === pre[i]) c += go(mask | (1 << i));
    memo.set(mask, c);
    return c;
  };
  return go(0);
}

const topoCount: DsaFamily = {
  id: "topo-count",
  make(r) {
    const { nodes, edges } = randomDag(r, r.int(5, 6), r.int(4, 7));
    const ans = countTopo(nodes, edges);
    if (ans < 2 || ans > 60) throw new Error("dull");
    const drops = edges.map((e) => ({ e, c: countTopo(nodes, edges.filter((x) => x !== e)) })).filter((x) => x.c !== ans);
    const drop = drops[0];
    return draft("topo-count", "topological-sort", edges, {
      stem: `Courses ${and(nodes)} have these prerequisites (X -> Y means X must come before Y): ${edgeText(edges)}. How many different orders are there to take all ${nodes.length} courses?`,
      correct: String(ans),
      distractors: nums(ans, drops.map((x) => x.c), 1),
      explanation: `Backtracking that always picks a course whose prerequisites are done counts ${ans} valid orders.${drop ? ` Forgetting the edge ${drop.e[0]} -> ${drop.e[1]} would give ${drop.c}.` : ""}`,
      py: `from itertools import permutations\nnodes = ${q(nodes.join(""))}\nedges = ${pyEdges(edges)}\ncount = 0\nfor p in permutations(nodes):\n    pos = {c: i for i, c in enumerate(p)}\n    if all(pos[u] < pos[v] for u, v in edges):\n        count += 1\nprint(count)`,
    });
  },
};

// ---------------------------------------------------------------- heaps

const heapsRopesRooms: DsaFamily = {
  id: "heap-ropes-rooms",
  make(r) {
    if (r.bool()) {
      const a = Array.from({ length: r.int(5, 6) }, () => r.int(1, 12));
      const join = (pickTwo: (h: number[]) => [number, number]) => {
        const h = [...a]; let cost = 0;
        while (h.length > 1) { const [x, y] = pickTwo(h); cost += x + y; h.push(x + y); }
        return cost;
      };
      const take = (h: number[], i: number) => h.splice(i, 1)[0];
      const minI = (h: number[]) => h.indexOf(Math.min(...h));
      const maxI = (h: number[]) => h.indexOf(Math.max(...h));
      const ans = join((h) => [take(h, minI(h)), take(h, minI(h))]);
      const largest = join((h) => [take(h, maxI(h)), take(h, maxI(h))]);
      let acc = a[0], seq = 0;
      for (const x of a.slice(1)) { acc += x; seq += acc; }
      return draft("heap-ropes", "heap", a, {
        stem: `Joining two ropes of lengths x and y costs x + y, and the result is one rope of length x + y. What is the minimum total cost to join ropes of lengths ${pyList(a)} into one rope?`,
        correct: String(ans),
        distractors: nums(ans, [seq, largest], 1),
        explanation: `Always join the two shortest ropes (a min-heap), for a total of ${ans}. Joining them in the given order instead costs ${seq}.`,
        py: `import heapq\nh = ${pyList(a)}\nheapq.heapify(h)\ncost = 0\nwhile len(h) > 1:\n    x = heapq.heappop(h)\n    y = heapq.heappop(h)\n    cost += x + y\n    heapq.heappush(h, x + y)\nprint(cost)`,
      });
    }
    const ms = Array.from({ length: r.int(6, 7) }, () => { const s = r.int(0, 8) * 5; return [s, s + r.int(1, 4) * 5] as [number, number]; });
    const peak = (closed: boolean) => {
      let best = 0;
      for (const [t] of ms) best = Math.max(best, ms.filter(([s, e]) => s <= t && (closed ? t <= e : t < e)).length);
      for (const [, t] of ms) best = Math.max(best, ms.filter(([s, e]) => s <= t && (closed ? t <= e : t < e)).length);
      return best;
    };
    const ans = peak(false), closed = peak(true);
    if (ans < 2) throw new Error("dull");
    const at = ms.map(([t]) => t).find((t) => ms.filter(([s, e]) => s <= t && t < e).length === ans)!;
    return draft("heap-rooms", "heap", ms, {
      stem: `Meetings (start, end) are: ${ms.map(([s, e]) => `(${s},${e})`).join(", ")}. A meeting that ends at time t frees its room for one starting at t. What is the minimum number of rooms needed?`,
      correct: String(ans),
      distractors: nums(ans, [closed, ms.length - ans], 1),
      explanation: `Sort by start time and keep a min-heap of end times. The most meetings running at once is ${ans}, at time ${at}${closed !== ans ? `; treating touching meetings as overlapping would wrongly give ${closed}` : ""}.`,
      py: `import heapq\nmeetings = [${ms.map(([s, e]) => `(${s}, ${e})`).join(", ")}]\nmeetings.sort()\nh = []\nfor s, e in meetings:\n    if h and h[0] <= s:\n        heapq.heappop(h)\n    heapq.heappush(h, e)\nprint(len(h))`,
    });
  },
};

const kthLargest: DsaFamily = {
  id: "kth-largest-heap",
  make(r) {
    const a = r.sample(Array.from({ length: 40 }, (_, i) => i + 1), r.int(7, 8));
    const k = r.int(2, 4);
    const desc = [...a].sort((x, y) => y - x), asc = [...a].sort((x, y) => x - y);
    const ans = desc[k - 1];
    const snippet = `import heapq\n\ndef f(nums, k):\n    h = []\n    for x in nums:\n        heapq.heappush(h, x)\n        if len(h) > k:\n            heapq.heappop(h)\n    return h[0]\n\nprint(f(${pyList(a)}, ${k}))`;
    return draft("kth-largest-heap", "heap", { a, k }, {
      stem: `What does this print?\n${code("python", snippet)}`,
      correct: String(ans),
      distractors: strs(String(ans), [asc[k - 1], desc[k], desc[k - 2], asc[0]].map(String)),
      explanation: `The min-heap keeps the ${k} largest numbers seen so far, and its top h[0] is the smallest of them: the ${["", "", "2nd", "3rd", "4th"][k]} largest overall, ${ans}.`,
      py: snippet,
    });
  },
};

// ---------------------------------------------------------------- binary search trees

function bst(keys: number[]) {
  const left = new Map<number, number>(), right = new Map<number, number>(), parent = new Map<number, number>();
  for (const k of keys.slice(1)) {
    let cur = keys[0];
    for (;;) {
      const side = k < cur ? left : right;
      if (!side.has(cur)) { side.set(cur, k); parent.set(k, cur); break; }
      cur = side.get(cur)!;
    }
  }
  const path = (k: number) => { const p = [k]; while (parent.has(p[0])) p.unshift(parent.get(p[0])!); return p; };
  return { left, right, parent, path, root: keys[0] };
}
const pyBst = (keys: number[]) => `keys = ${pyList(keys)}\nleft, right = {}, {}\nroot = keys[0]\nfor k in keys[1:]:\n    cur = root\n    while True:\n        side = left if k < cur else right\n        if cur not in side:\n            side[cur] = k\n            break\n        cur = side[cur]\n`;

const bstInsert: DsaFamily = {
  id: "bst-insert",
  make(r) {
    const keys = r.sample(Array.from({ length: 60 }, (_, i) => i + 1), r.int(8, 9));
    const t = bst(keys);
    const intro = `These keys are inserted, in this order, into an empty binary search tree: ${keys.join(", ")}.`;
    const others = r.shuffle(keys);
    const kind = r.pick(["lca", "height", "succ"] as const);
    if (kind === "lca") {
      const [a, b] = r.sample(keys.slice(1), 2);
      const pa = t.path(a), pb = t.path(b);
      let i = 0;
      while (i + 1 < pa.length && i + 1 < pb.length && pa[i + 1] === pb[i + 1]) i++;
      const ans = pa[i];
      if (ans === t.root && r.bool(0.6)) throw new Error("prefer a deeper LCA");
      return draft("bst-lca", "binary-search-tree", { keys, a, b }, {
        stem: `${intro} What is the lowest common ancestor (LCA) of nodes ${a} and ${b}?`,
        correct: String(ans),
        distractors: strs(String(ans), [t.root, t.parent.get(a)!, t.parent.get(b)!, a, b, ...others].map(String)),
        explanation: `The path from the root to ${a} is ${pa.join(" -> ")} and to ${b} is ${pb.join(" -> ")}. The deepest node on both paths is ${ans}.`,
        py: `${pyBst(keys)}a, b = ${a}, ${b}\ncur = root\nwhile not (min(a, b) <= cur <= max(a, b)):\n    cur = left[cur] if max(a, b) < cur else right[cur]\nprint(cur)`,
      });
    }
    if (kind === "height") {
      const deepest = keys.reduce((x, k) => (t.path(k).length > t.path(x).length ? k : x), keys[0]);
      const p = t.path(deepest), h = p.length - 1;
      return draft("bst-height", "binary-search-tree", { keys }, {
        stem: `${intro} What is the height of the tree (the number of edges on the longest path from the root to a leaf)?`,
        correct: String(h),
        distractors: nums(h, [h + 1, Math.floor(Math.log2(keys.length)), h - 1], 0),
        explanation: `The deepest leaf is ${deepest}, on the path ${p.join(" -> ")}, which has ${h} edges.`,
        py: `${pyBst(keys)}def h(x):\n    if x is None:\n        return -1\n    return 1 + max(h(left.get(x)), h(right.get(x)))\nprint(h(root))`,
      });
    }
    const x = r.pick(keys.filter((k) => k !== Math.max(...keys)));
    const ans = Math.min(...keys.filter((k) => k > x));
    const pred = keys.filter((k) => k < x);
    const hasRight = t.right.has(x);
    return draft("bst-successor", "binary-search-tree", { keys, x }, {
      stem: `${intro} What is the in-order successor of ${x} (the key right after it in an in-order traversal)?`,
      correct: String(ans),
      distractors: strs(String(ans), [
        ...(hasRight ? [t.right.get(x)!] : []), ...(t.parent.has(x) ? [t.parent.get(x)!] : []),
        ...(pred.length ? [Math.max(...pred)] : []), keys[keys.indexOf(x) + 1] ?? t.root, t.root, ...others,
      ].map(String)),
      explanation: hasRight
        ? `${x} has a right subtree, so its successor is the leftmost key in that subtree: ${ans}.`
        : `${x} has no right subtree, so its successor is the nearest ancestor whose left subtree contains ${x}: ${ans}.`,
      py: `${pyBst(keys)}x = ${x}\ncur = right.get(x)\nif cur is not None:\n    while cur in left:\n        cur = left[cur]\nelse:\n    cur, best = root, None\n    while cur != x:\n        if x < cur:\n            best = cur\n            cur = left[cur]\n        else:\n            cur = right[cur]\n    cur = best\nprint(cur)`,
    });
  },
};

function preorder(keys: number[]): number[] {
  const t = bst(keys);
  const out: number[] = [];
  const go = (k: number | undefined) => { if (k === undefined) return; out.push(k); go(t.left.get(k)); go(t.right.get(k)); };
  go(t.root);
  return out;
}
/** Null if p is a valid BST pre-order, else [the key that breaks it, the key it must exceed]. */
function preorderFault(p: number[]): [number, number] | null {
  const st: number[] = []; let low = -Infinity;
  for (const x of p) {
    if (x < low) return [x, low];
    while (st.length && st[st.length - 1] < x) low = st.pop()!;
    st.push(x);
  }
  return null;
}

const bstPreorder: DsaFamily = {
  id: "bst-preorder-invalid",
  make(r) {
    const keys = r.sample(Array.from({ length: 30 }, (_, i) => i + 1), 6);
    const valid = new Set<string>();
    for (let k = 0; k < 30 && valid.size < 3; k++) valid.add(pyList(preorder(r.shuffle(keys))));
    if (valid.size < 3) throw new Error("too few trees");
    let bad: number[] | null = null;
    for (let k = 0; k < 30 && !bad; k++) {
      const p = JSON.parse(r.pick([...valid])) as number[];
      const [i, j] = r.sample([1, 2, 3, 4, 5], 2);
      [p[i], p[j]] = [p[j], p[i]];
      if (preorderFault(p)) bad = p;
    }
    if (!bad) throw new Error("no invalid swap");
    const [x, low] = preorderFault(bad)!;
    const correct = pyList(bad);
    const distractors = [...valid];
    return draft("bst-preorder-invalid", "binary-search-tree", { correct, distractors }, {
      stem: "Which of these sequences can NOT be the pre-order traversal of a binary search tree?",
      correct,
      distractors,
      explanation: `In ${correct}, once the traversal moves into the right subtree of ${low}, every later key must be greater than ${low}, but ${x} follows. The other three sequences each form a valid BST.`,
      py: `options = [${[correct, ...distractors].join(", ")}]\ndef ok(p):\n    stack, low = [], -1\n    for x in p:\n        if x < low:\n            return False\n        while stack and stack[-1] < x:\n            low = stack.pop()\n        stack.append(x)\n    return True\nfor p in options:\n    if not ok(p):\n        print(p)`,
    });
  },
};

// ---------------------------------------------------------------- union-find

const unionFind: DsaFamily = {
  id: "union-find",
  make(r) {
    const n = r.int(6, 8);
    const pairs: [number, number][] = [];
    for (let u = 1; u <= n; u++) for (let v = u + 1; v <= n; v++) pairs.push([u, v]);
    const edges = r.sample(pairs, r.int(5, 7));
    const parent = Array.from({ length: n + 1 }, (_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : find(parent[x]));
    const redundant: [number, number][] = [];
    let sets = n;
    for (const [u, v] of edges) { const a = find(u), b = find(v); if (a === b) redundant.push([u, v]); else { parent[a] = b; sets--; } }
    if (!redundant.length) throw new Error("no redundant edge");
    const et = (e: [number, number]) => `(${e[0]}, ${e[1]})`;
    const intro = `Using union-find on nodes 1 to ${n}, edges are processed in this order: ${edges.map(et).join(", ")}.`;
    const py = (out: string) => `edges = [${edges.map(et).join(", ")}]\nparent = list(range(${n + 1}))\ndef find(x):\n    while parent[x] != x:\n        x = parent[x]\n    return x\nsets, first = ${n}, None\nfor u, v in edges:\n    a, b = find(u), find(v)\n    if a == b:\n        if first is None:\n            first = (u, v)\n    else:\n        parent[a] = b\n        sets -= 1\nprint(${out})`;
    if (r.bool()) {
      return draft("union-find-sets", "union-find", { n, edges }, {
        stem: `${intro} How many sets remain at the end?`,
        correct: String(sets),
        distractors: nums(sets, [n - edges.length, sets + 1, sets - 1], 1),
        explanation: `${and(redundant.map(et))} ${redundant.length > 1 ? "join nodes" : "joins nodes"} already in the same set, so only ${edges.length - redundant.length} of the ${edges.length} edges merge sets: ${n} - ${edges.length - redundant.length} = ${sets}.`,
        py: py("sets"),
      });
    }
    const first = redundant[0];
    const correct = et(first);
    return draft("union-find-redundant", "union-find", { n, edges }, {
      stem: `${intro} Which edge is the first to join two nodes that are already in the same set?`,
      correct,
      distractors: strs(correct, r.shuffle(edges.filter((e) => e !== first)).map(et)),
      explanation: `Before ${correct} is processed, ${first[0]} and ${first[1]} are already connected through earlier edges, so find gives both the same root.`,
      py: py("first"),
    });
  },
};

// ---------------------------------------------------------------- backtracking

const backtrackingCount: DsaFamily = {
  id: "backtracking-count",
  make(r) {
    if (r.bool(0.65)) {
      const a = r.sample(Array.from({ length: 15 }, (_, i) => i + 1), r.int(6, 7)).sort((x, y) => x - y);
      const t = r.int(8, 25);
      const subs: number[][] = [];
      for (let m = 1; m < 1 << a.length; m++) { const s = a.filter((_, i) => m >> i & 1); if (sum(s) === t) subs.push(s); }
      if (!subs.length || subs.length > 5) throw new Error("dull");
      const reuse = Array(t + 1).fill(0); reuse[0] = 1;
      for (const c of a) for (let x = c; x <= t; x++) reuse[x] += reuse[x - c];
      return draft("backtracking-subset-sum", "backtracking", { a, t }, {
        stem: `A backtracking search lists every subset of ${pyList(a)} (each number used at most once) whose sum is exactly ${t}. How many such subsets are there?`,
        correct: String(subs.length),
        distractors: nums(subs.length, [reuse[t]], 0),
        explanation: subs.length === 1
          ? `The only subset is {${subs[0].join(", ")}}.`
          : `The subsets are ${and(subs.map((s) => `{${s.join(", ")}}`))}. No other combination adds to exactly ${t}.`,
        py: `nums = ${pyList(a)}\nt = ${t}\ndef go(i, s):\n    if s == t:\n        return 1\n    if i == len(nums) or s > t:\n        return 0\n    return go(i + 1, s + nums[i]) + go(i + 1, s)\nprint(go(0, 0))`,
      });
    }
    const w = randWord(r, "ABCDE", 4, 6).split("").sort().join("");
    const counts = [...new Set(w)].map((c) => w.split(c).length - 1);
    if (Math.max(...counts) < 2) throw new Error("no repeats");
    const f = (k: number): number => (k < 2 ? 1 : k * f(k - 1));
    const ans = f(w.length) / counts.reduce((p, c) => p * f(c), 1);
    const word = r.shuffle(w.split("")).join("");
    return draft("backtracking-perms", "backtracking", w, {
      stem: `A backtracking search lists every distinct arrangement of all the letters in "${word}" (equal letters are not told apart). How many arrangements does it list?`,
      correct: String(ans),
      distractors: nums(ans, [f(w.length), f(w.length) / f(Math.max(...counts)), ans * 2], 1),
      explanation: `There are ${w.length}! orderings, divided by the factorial of each repeated letter's count (${counts.filter((c) => c > 1).map((c) => `${c}!`).join(" x ")}): ${ans}.`,
      py: `from itertools import permutations\nprint(len(set(permutations(${q(word)}))))`,
    });
  },
};

// ---------------------------------------------------------------- monotonic stack

const monotonicStack: DsaFamily = {
  id: "monotonic-stack",
  make(r) {
    if (r.bool()) {
      const a = Array.from({ length: 7 }, () => r.int(1, 9));
      if (new Set(a).size === a.length) throw new Error("want a duplicate");
      const next = (ok: (y: number, x: number) => boolean) => a.map((x, i) => a.slice(i + 1).find((y) => ok(y, x)) ?? -1);
      const res = next((y, x) => y > x);
      const ge = next((y, x) => y >= x);
      const prev = a.map((x, i) => a.slice(0, i).reverse().find((y) => y > x) ?? -1);
      const sufMax = a.map((_, i) => (i + 1 < a.length ? Math.max(...a.slice(i + 1)) : -1));
      const snippet = `def nge(a):\n    res = [-1] * len(a)\n    st = []\n    for i, x in enumerate(a):\n        while st and a[st[-1]] < x:\n            res[st.pop()] = x\n        st.append(i)\n    return res\n\nprint(nge(${pyList(a)}))`;
      return draft("monotonic-nge", "monotonic-stack", a, {
        stem: `What does this print?\n${code("python", snippet)}`,
        correct: pyList(res),
        distractors: strs(pyList(res), [pyList(ge), pyList(sufMax), pyList(prev)]),
        explanation: `Each index waits on the stack until a strictly larger value arrives, giving the next greater element to the right: ${a.map((x, i) => `${x}->${res[i]}`).join(", ")}. Equal values do not pop each other.`,
        py: snippet,
      });
    }
    const h = Array.from({ length: r.int(6, 8) }, () => r.int(1, 8));
    let ans = 0, bi = 0, bj = 0;
    for (let i = 0; i < h.length; i++) for (let j = i; j < h.length; j++) {
      const area = Math.min(...h.slice(i, j + 1)) * (j - i + 1);
      if (area > ans) { ans = area; bi = i; bj = j; }
    }
    const pair = Math.max(...h.slice(1).map((x, i) => 2 * Math.min(x, h[i])));
    const lo = Math.min(...h.slice(bi, bj + 1));
    return draft("monotonic-histogram", "monotonic-stack", h, {
      stem: `A histogram has bars of width 1 with heights ${pyList(h)}. What is the area of the largest rectangle that fits inside it?`,
      correct: String(ans),
      distractors: nums(ans, [Math.max(...h), Math.min(...h) * h.length, pair], 1),
      explanation: `The best rectangle spans ${bj - bi + 1} bar${bj > bi ? "s" : ""} (positions ${bi + 1} to ${bj + 1}) at height ${lo}: ${lo} x ${bj - bi + 1} = ${ans}. A monotonic stack finds it in one pass.`,
      py: `h = ${pyList(h)} + [0]\nst, best = [], 0\nfor i, x in enumerate(h):\n    start = i\n    while st and st[-1][1] >= x:\n        j, y = st.pop()\n        best = max(best, y * (i - j))\n        start = j\n    st.append((start, x))\nprint(best)`,
    });
  },
};

// ---------------------------------------------------------------- greedy vs optimal

const intervalGreedy: DsaFamily = {
  id: "interval-greedy",
  make(r) {
    const iv = Array.from({ length: r.int(6, 7) }, () => { const s = r.int(0, 14); return [s, s + r.int(1, 7)] as [number, number]; });
    const pick = (order: [number, number][]) => {
      const taken: [number, number][] = [];
      for (const x of order) if (taken.every(([s, e]) => x[1] <= s || x[0] >= e)) taken.push(x);
      return taken;
    };
    const byEnd = pick([...iv].sort((a, b) => a[1] - b[1] || a[0] - b[0]));
    const byStart = pick([...iv].sort((a, b) => a[0] - b[0] || a[1] - b[1])).length;
    const byLen = pick([...iv].sort((a, b) => a[1] - a[0] - (b[1] - b[0]) || a[0] - b[0])).length;
    const ans = byEnd.length;
    if (byStart === ans) throw new Error("greedy by start is optimal");
    const fmt = (x: [number, number]) => `(${x[0]}, ${x[1]})`;
    return draft("interval-greedy", "greedy", iv, {
      stem: `You can attend one talk at a time, and a talk ending at time t lets you start another at t. Talks (start, end): ${iv.map(fmt).join(", ")}. What is the largest number of talks you can attend?`,
      correct: String(ans),
      distractors: nums(ans, [byStart, byLen], 1),
      explanation: `Sorting by end time and taking every talk that starts after the last one ends picks ${ans}: ${byEnd.sort((a, b) => a[0] - b[0]).map(fmt).join(", ")}. Picking by earliest start gives only ${byStart}.`,
      py: `talks = [${iv.map(fmt).join(", ")}]\ntalks.sort(key=lambda t: (t[1], t[0]))\ncount, end = 0, -1\nfor s, e in talks:\n    if s >= end:\n        count += 1\n        end = e\nprint(count)`,
    });
  },
};

export const HARD_FAMILIES: DsaFamily[] = [
  coinChange, knapsack, gridPaths, sequenceDp, dijkstra, bellmanFord, gridBfs, cycleEdge, topoInvalid,
  topoCount, heapsRopesRooms, kthLargest, bstInsert, bstPreorder, unionFind, backtrackingCount, monotonicStack,
  intervalGreedy,
];
