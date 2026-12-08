// Medium DSA templates for strings and graphs (specs/features/dsa-lld-25). Built as their own block so the
// original 3,000 generated questions keep their codes and content. Answers are computed here; `py` reproduces them.
import type { Rng } from "../rng";
import type { DsaFamily } from "./types";
import { draft, fence, pyList } from "./medium";

const word = (r: Rng, n: number, alphabet: string) => Array.from({ length: n }, () => r.pick(alphabet.split(""))).join("");

// ---------- strings ----------

const firstUniqueSrc = (s: string) =>
  `def first_unique(s):\n    count = {}\n    for ch in s:\n        count[ch] = count.get(ch, 0) + 1\n    for i, ch in enumerate(s):\n        if count[ch] == 1:\n            return i\n    return -1\n\nprint(first_unique('${s}'))`;

const firstUnique: DsaFamily = {
  id: "str-first-unique",
  make(r) {
    const s = word(r, r.int(6, 9), "abcde");
    const count = new Map<string, number>();
    for (const ch of s) count.set(ch, (count.get(ch) ?? 0) + 1);
    const idx = [...s].findIndex((ch) => count.get(ch) === 1);
    const lastUnique = [...s].map((ch, i) => (count.get(ch) === 1 ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    const firstRepeat = [...s].findIndex((ch) => (count.get(ch) ?? 0) > 1);
    const src = firstUniqueSrc(s);
    return draft(this.id, "strings", [s], {
      stem: `What does this print?\n${fence(src)}`,
      correct: String(idx),
      wrong: [String(lastUnique), String(idx + 1), String(firstRepeat), "-1", "0", String(s.length - 1), String(idx - 1)],
      explanation: idx === -1
        ? `Every character in '${s}' appears more than once, so the second loop never returns and the function returns -1.`
        : `The first pass counts each character. The second pass walks from the left; '${s[idx]}' at index ${idx} is the first character whose count is 1.`,
      py: src,
    });
  },
};

const longestSrc = (s: string) =>
  `def longest(s):\n    seen = {}\n    start = best = 0\n    for i, ch in enumerate(s):\n        if ch in seen and seen[ch] >= start:\n            start = seen[ch] + 1\n        seen[ch] = i\n        best = max(best, i - start + 1)\n    return best\n\nprint(longest('${s}'))`;

function longestRun(s: string, checkStart: boolean) {
  const seen = new Map<string, number>();
  let start = 0, best = 0;
  [...s].forEach((ch, i) => {
    if (seen.has(ch) && (!checkStart || seen.get(ch)! >= start)) start = seen.get(ch)! + 1;
    seen.set(ch, i);
    best = Math.max(best, i - start + 1);
  });
  return best;
}

const longestUnique: DsaFamily = {
  id: "str-longest-unique",
  make(r) {
    const s = word(r, r.int(7, 10), "abcdef");
    const best = longestRun(s, true);
    const src = longestSrc(s);
    return draft(this.id, "strings", [s], {
      stem: `This sliding window finds the length of the longest substring without repeating characters. What does it print?\n${fence(src)}`,
      correct: String(best),
      wrong: [String(new Set(s).size), String(longestRun(s, false)), String(best + 1), String(best - 1), String(s.length), String(best + 2)],
      explanation: `The window [start, i] never holds a repeated character: when ch was last seen inside the window, start jumps past it. The widest such window in '${s}' has length ${best}.`,
      py: src,
    });
  },
};

// ---------- graphs ----------

/** A random undirected graph on n nodes with m distinct edges; neighbour lists sorted. */
function graph(r: Rng, n: number, m: number) {
  const all: [number, number][] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) all.push([a, b]);
  const edges = r.sample(all, m);
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
  adj.forEach((l) => l.sort((x, y) => x - y));
  return { adj, edges };
}
const pyGraph = (adj: number[][]) => `graph = {${adj.map((l, i) => `${i}: ${pyList(l)}`).join(", ")}}`;

function bfs(adj: number[][], start: number, rev = false) {
  const seen = new Set([start]), order: number[] = [], q = [start];
  while (q.length) {
    const u = q.shift()!;
    order.push(u);
    for (const v of rev ? [...adj[u]].reverse() : adj[u]) if (!seen.has(v)) { seen.add(v); q.push(v); }
  }
  return order;
}
function dfs(adj: number[][], u: number, seen = new Set<number>(), out: number[] = []) {
  seen.add(u); out.push(u);
  for (const v of adj[u]) if (!seen.has(v)) dfs(adj, v, seen, out);
  return out;
}

const bfsOrder: DsaFamily = {
  id: "graph-bfs-order",
  make(r) {
    const n = r.int(5, 7);
    const { adj } = graph(r, n, r.int(n, n + 3));
    const start = r.int(0, n - 1);
    const order = bfs(adj, start);
    if (order.length < 4) throw new Error("too few reachable nodes");
    const src = `from collections import deque\n\n${pyGraph(adj)}\n\ndef bfs(start):\n    seen = {start}\n    order = []\n    q = deque([start])\n    while q:\n        node = q.popleft()\n        order.append(node)\n        for nxt in graph[node]:\n            if nxt not in seen:\n                seen.add(nxt)\n                q.append(nxt)\n    return order\n\nprint(bfs(${start}))`;
    return draft(this.id, "graphs", [adj, start], {
      stem: `What does this print?\n${fence(src)}`,
      correct: pyList(order),
      wrong: [pyList(dfs(adj, start)), pyList(bfs(adj, start, true)), pyList([...order].sort((a, b) => a - b)), pyList([start, ...order.slice(1).reverse()])],
      explanation: `BFS visits nodes level by level: first ${start}, then its neighbours ${pyList(adj[start])} in list order, then their unseen neighbours, giving ${pyList(order)}.`,
      py: src,
    });
  },
};

function components(adj: number[][]) {
  const seen = new Set<number>();
  let c = 0;
  for (let s = 0; s < adj.length; s++) if (!seen.has(s)) { c++; dfs(adj, s, seen); }
  return c;
}

const componentCount: DsaFamily = {
  id: "graph-components",
  make(r) {
    const n = r.int(6, 9);
    const m = r.int(2, n - 2);
    const { adj } = graph(r, n, m);
    const c = components(adj);
    const isolated = adj.filter((l) => !l.length).length;
    const src = `${pyGraph(adj)}\n\ndef components(n):\n    seen = set()\n    count = 0\n    for s in range(n):\n        if s in seen:\n            continue\n        count += 1\n        stack = [s]\n        while stack:\n            u = stack.pop()\n            if u in seen:\n                continue\n            seen.add(u)\n            stack.extend(graph[u])\n    return count\n\nprint(components(${n}))`;
    return draft(this.id, "graphs", [adj], {
      stem: `How many connected components does this count?\n${fence(src)}`,
      correct: String(c),
      wrong: [String(c + 1), String(c - 1), String(m), String(n - m), String(isolated), String(n), String(c + 2)].filter((x) => Number(x) >= 1),
      explanation: `Each outer-loop start that is not yet seen opens a new component, and the stack then marks everything reachable from it. This ${n}-node graph with ${m} edges has ${c} components.`,
      py: src,
    });
  },
};

export const MEDIUM_EXTRA_FAMILIES: DsaFamily[] = [firstUnique, longestUnique, bfsOrder, componentCount];
