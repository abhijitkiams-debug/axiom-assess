// Medium DSA templates (specs/features/dsa-lld-bank). Every answer is computed here by running the same
// algorithm the Python snippet shows; `py` reproduces it for the verification script.
import type { Rng } from "../rng";
import type { DsaDraft, DsaFamily } from "./types";

type Val = number | string;
const pyVal = (v: Val) => (typeof v === "string" ? `'${v}'` : String(v));
export const pyList = (a: readonly Val[]) => `[${a.map(pyVal).join(", ")}]`;
export const fence = (src: string) => "```python\n" + src + "\n```";

/** Wrong options: unique, not the correct one, at least 3 (throw so the builder retries). */
function wrongs(correct: string, cands: string[]): string[] {
  const out: string[] = [];
  for (const c of cands) if (c && c !== correct && !out.includes(c)) out.push(c);
  if (out.length < 3) throw new Error("not enough distractors");
  return out;
}

export function draft(id: string, topic: string, inputs: unknown, d: Omit<DsaDraft, "tags" | "signature" | "distractors"> & { wrong: string[] }): DsaDraft {
  return {
    stem: d.stem,
    correct: d.correct,
    distractors: wrongs(d.correct, d.wrong),
    explanation: d.explanation,
    tags: ["dsa", topic],
    signature: `${id}:${JSON.stringify(inputs)}`,
    py: d.py,
  };
}

const arr = (r: Rng, n: number, lo: number, hi: number) => Array.from({ length: n }, () => r.int(lo, hi));
const range = (lo: number, hi: number) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
const sortNum = (a: number[]) => a.slice().sort((x, y) => x - y);
const same = (a: readonly Val[], b: readonly Val[]) => a.length === b.length && a.every((v, i) => v === b[i]);

// ---------- hashing ----------

const twoSum: DsaFamily = {
  id: "two-sum-hash",
  make(r) {
    const nums = arr(r, r.int(5, 8), 1, 12);
    const [i0, j0] = sortNum(r.sample(range(0, nums.length - 1), 2));
    const k = nums[i0] + nums[j0];
    const find = (checkFirst: boolean, last: boolean) => {
      const seen = new Map<number, number>();
      let res: [number, number] | null = null;
      for (let i = 0; i < nums.length; i++) {
        if (!checkFirst) seen.set(nums[i], i);
        if (seen.has(k - nums[i])) {
          res = [seen.get(k - nums[i])!, i];
          if (!last) return res;
        }
        if (checkFirst) seen.set(nums[i], i);
      }
      return res;
    };
    const tup = (p: [number, number] | null) => (p ? `(${p[0]}, ${p[1]})` : "None");
    const got = find(true, false)!;
    const src = `def f(nums, k):\n    seen = {}\n    for i, x in enumerate(nums):\n        if k - x in seen:\n            return (seen[k - x], i)\n        seen[x] = i\n    return None\n\nprint(f(${pyList(nums)}, ${k}))`;
    return draft(this.id, "hashing", [nums, k], {
      stem: `What does this print?\n${fence(src)}`,
      correct: tup(got),
      wrong: [tup(find(true, true)), tup([got[1], got[0]]), tup(find(false, false)), "None", tup([got[0] + 1, got[1] + 1])],
      explanation: `At i = ${got[1]} (x = ${nums[got[1]]}) the needed value ${k - nums[got[1]]} is already in the map at index ${got[0]}, so f returns at once. The map stores the latest index seen for each value.`,
      py: src,
    });
  },
};

const prefixCount: DsaFamily = {
  id: "prefix-sum-count",
  make(r) {
    const a = arr(r, r.int(6, 9), -3, 5);
    const k = r.int(-2, 6);
    const count = (seed: boolean) => {
      const seen = new Map<number, number>(seed ? [[0, 1]] : []);
      let total = 0;
      let ans = 0;
      for (const x of a) {
        total += x;
        ans += seen.get(total - k) ?? 0;
        seen.set(total, (seen.get(total) ?? 0) + 1);
      }
      return ans;
    };
    const ans = count(true);
    if (ans < 1) throw new Error("no subarray");
    const src = `def count_k(a, k):\n    seen = {0: 1}\n    total = ans = 0\n    for x in a:\n        total += x\n        ans += seen.get(total - k, 0)\n        seen[total] = seen.get(total, 0) + 1\n    return ans`;
    return draft(this.id, "hashing", [a, k], {
      stem: `What does count_k(${pyList(a)}, ${k}) return?\n${fence(src)}`,
      correct: String(ans),
      wrong: [String(count(false)), String(ans + 1), String(ans - 1), String(ans + 2)],
      explanation: `It counts subarrays that sum to ${k}: each earlier prefix sum equal to total - k marks one such subarray ending here. Starting with {0: 1} also counts subarrays that begin at index 0.`,
      py: `${src}\n\nprint(count_k(${pyList(a)}, ${k}))`,
    });
  },
};

// ---------- two pointers ----------

const pairCount: DsaFamily = {
  id: "two-pointer-pairs",
  make(r) {
    const a = sortNum(arr(r, r.int(6, 9), 1, 15));
    const t = r.int(a[0] + a[1], a[a.length - 1] + a[a.length - 2]);
    let lo = 0;
    let hi = a.length - 1;
    let pairs = 0;
    while (lo < hi) {
      const s = a[lo] + a[hi];
      if (s === t) { pairs++; lo++; hi--; } else if (s < t) lo++; else hi--;
    }
    if (pairs < 1) throw new Error("no pair");
    let brute = 0;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] + a[j] === t) brute++;
    const src = `def count_pairs(a, t):\n    lo, hi = 0, len(a) - 1\n    pairs = 0\n    while lo < hi:\n        s = a[lo] + a[hi]\n        if s == t:\n            pairs += 1\n            lo, hi = lo + 1, hi - 1\n        elif s < t:\n            lo += 1\n        else:\n            hi -= 1\n    return pairs\n\nprint(count_pairs(${pyList(a)}, ${t}))`;
    return draft(this.id, "two-pointers", [a, t], {
      stem: `What does this print?\n${fence(src)}`,
      correct: String(pairs),
      wrong: [String(brute), String(pairs + 1), String(pairs * 2), String(pairs - 1), String(pairs + 2)],
      explanation: `A sum below ${t} moves lo right, a sum above moves hi left, and a match counts once and moves both pointers inward. The loop finds ${pairs} match(es) before the pointers meet.`,
      py: src,
    });
  },
};

const dedupe: DsaFamily = {
  id: "dedupe-in-place",
  make(r) {
    const orig = sortNum(arr(r, r.int(6, 9), 0, 9));
    if (new Set(orig).size === orig.length) throw new Error("no duplicates");
    const a = orig.slice();
    let k = 1;
    for (let i = 1; i < a.length; i++) if (a[i] !== a[k - 1]) a[k++] = a[i];
    const src = `def dedupe(a):\n    k = 1\n    for i in range(1, len(a)):\n        if a[i] != a[k - 1]:\n            a[k] = a[i]\n            k += 1\n    return k\n\na = ${pyList(orig)}\nk = dedupe(a)\nprint(k, a)`;
    return draft(this.id, "two-pointers", orig, {
      stem: `What does this print?\n${fence(src)}`,
      correct: `${k} ${pyList(a)}`,
      wrong: [`${k} ${pyList(a.slice(0, k))}`, `${k} ${pyList(orig)}`, `${k + 1} ${pyList(a)}`, `${k - 1} ${pyList(a)}`],
      explanation: `k counts the ${k} distinct values, which are copied to the front. The list is never shortened, so the old values from index ${k} on stay where they were.`,
      py: src,
    });
  },
};

// ---------- sliding window ----------

const windowMax: DsaFamily = {
  id: "window-max-sum",
  make(r) {
    const a = arr(r, r.int(7, 10), -5, 9);
    const k = r.int(2, 4);
    const run = (ties: boolean) => {
      let cur = a.slice(0, k).reduce((s, x) => s + x, 0);
      let best = cur;
      let at = 0;
      for (let i = k; i < a.length; i++) {
        cur += a[i] - a[i - k];
        if (cur > best || (ties && cur === best)) { best = cur; at = i - k + 1; }
      }
      return [best, at] as const;
    };
    const [best, at] = run(false);
    const tie = run(true);
    const first = a.slice(0, k).reduce((s, x) => s + x, 0);
    const src = `def best_window(a, k):\n    cur = sum(a[:k])\n    best, at = cur, 0\n    for i in range(k, len(a)):\n        cur += a[i] - a[i - k]\n        if cur > best:\n            best, at = cur, i - k + 1\n    return (best, at)\n\nprint(best_window(${pyList(a)}, ${k}))`;
    return draft(this.id, "sliding-window", [a, k], {
      stem: `What does this print?\n${fence(src)}`,
      correct: `(${best}, ${at})`,
      wrong: [`(${best}, ${at + k - 1})`, `(${tie[0]}, ${tie[1]})`, `(${first}, 0)`, `(${best}, ${at + 1})`, `(${best + 1}, ${at})`],
      explanation: `The window of size ${k} slides by adding a[i] and dropping a[i - k]. Its largest sum is ${best}, first reached by the window starting at index ${at}; the strict > keeps the earliest one.`,
      py: src,
    });
  },
};

const shortestSum: DsaFamily = {
  id: "shortest-subarray-sum",
  make(r) {
    const a = arr(r, r.int(6, 9), 1, 9);
    const total = a.reduce((s, x) => s + x, 0);
    const s = r.int(Math.max(...a) + 1, total);
    const run = (loop: boolean) => {
      let lo = 0;
      let sum = 0;
      let best = a.length + 1;
      for (let hi = 0; hi < a.length; hi++) {
        sum += a[hi];
        while (sum >= s) {
          best = Math.min(best, hi - lo + 1);
          sum -= a[lo++];
          if (!loop) break;
        }
      }
      return best <= a.length ? best : 0;
    };
    const best = run(true);
    const src = `def shortest(a, s):\n    lo = total = 0\n    best = len(a) + 1\n    for hi, x in enumerate(a):\n        total += x\n        while total >= s:\n            best = min(best, hi - lo + 1)\n            total -= a[lo]\n            lo += 1\n    return best if best <= len(a) else 0`;
    return draft(this.id, "sliding-window", [a, s], {
      stem: `shortest(a, s) returns the length of the shortest run of consecutive elements whose sum is at least s. What does shortest(${pyList(a)}, ${s}) return?\n${fence(src)}`,
      correct: String(best),
      wrong: [String(run(false)), String(best + 1), String(best - 1), "0", String(best + 2)].filter((x) => x !== "-1"),
      explanation: `The window grows on the right and shrinks from the left while its sum is still at least ${s}. The shortest window that qualifies has length ${best}.`,
      py: `${src}\n\nprint(shortest(${pyList(a)}, ${s}))`,
    });
  },
};

// ---------- stacks and queues ----------

const rpnStack: DsaFamily = {
  id: "rpn-stack",
  make(r) {
    const tokens: string[] = [String(r.int(1, 9)), String(r.int(1, 9))];
    let depth = 2;
    const extra = r.int(4, 6);
    for (let i = 0; i < extra; i++) {
      if (depth >= 2 && r.bool(0.55)) { tokens.push(r.pick(["+", "-"])); depth--; } else { tokens.push(String(r.int(1, 9))); depth++; }
    }
    if (!tokens.includes("-") || tokens.filter((t) => t === "+" || t === "-").length < 2) throw new Error("too few ops");
    const run = (swap: boolean) => {
      const st: number[] = [];
      for (const t of tokens) {
        if (t === "+" || t === "-") {
          const b = st.pop()!;
          const a = st.pop()!;
          st.push(t === "+" ? a + b : swap ? b - a : a - b);
        } else st.push(Number(t));
      }
      return st;
    };
    const st = run(false);
    const sw = run(true);
    const src = `def run(tokens):\n    st = []\n    for t in tokens:\n        if t == '+':\n            b, a = st.pop(), st.pop()\n            st.append(a + b)\n        elif t == '-':\n            b, a = st.pop(), st.pop()\n            st.append(a - b)\n        else:\n            st.append(int(t))\n    return st\n\nprint(run('${tokens.join(" ")}'.split()))`;
    return draft(this.id, "stack", tokens, {
      stem: `What does this print?\n${fence(src)}`,
      correct: pyList(st),
      wrong: [pyList(sw), pyList(st.slice().reverse()), pyList(sw.slice().reverse()), pyList([st[st.length - 1]]), pyList([...st.slice(0, -1), st[st.length - 1] + 1])],
      explanation: `Each operator pops b (the top) and then a, and pushes a + b or a - b. Whatever has not been consumed stays on the stack, bottom first: ${pyList(st)}.`,
      py: src,
    });
  },
};

const queueRotate: DsaFamily = {
  id: "queue-rotation",
  make(r) {
    const vals = r.sample(range(1, 20), r.int(5, 7));
    const k = r.int(2, 4);
    const sim = (step: number) => {
      const q = vals.slice();
      const out: number[] = [];
      while (q.length) {
        for (let i = 0; i < step - 1; i++) q.push(q.shift()!);
        out.push(q.shift()!);
      }
      return out;
    };
    const order = sim(k);
    const src = `from collections import deque\n\ndef order(vals, k):\n    q = deque(vals)\n    out = []\n    while q:\n        for _ in range(k - 1):\n            q.append(q.popleft())\n        out.append(q.popleft())\n    return out\n\nprint(order(${pyList(vals)}, ${k}))`;
    return draft(this.id, "queue", [vals, k], {
      stem: `What does this print?\n${fence(src)}`,
      correct: pyList(order),
      wrong: [pyList(sim(k + 1)), pyList(sim(k - 1)), pyList(order.slice().reverse()), pyList(sim(k + 2))],
      explanation: `Each round moves ${k - 1} element(s) from the front to the back, then removes the new front. So every ${k}th remaining element leaves, counting round the queue.`,
      py: src,
    });
  },
};

// ---------- binary search ----------

const bsTrace: DsaFamily = {
  id: "binary-search-trace",
  make(r) {
    const a = sortNum(r.sample(range(1, 40), r.int(7, 11)));
    const t = r.bool(0.6) ? r.pick(a) : r.pick(range(0, 41).filter((x) => !a.includes(x)));
    const closed = (ceil: boolean) => {
      let lo = 0;
      let hi = a.length - 1;
      const seen: number[] = [];
      while (lo <= hi) {
        const mid = ceil ? Math.floor((lo + hi + 1) / 2) : Math.floor((lo + hi) / 2);
        seen.push(a[mid]);
        if (a[mid] === t) return seen;
        if (a[mid] < t) lo = mid + 1; else hi = mid - 1;
      }
      return seen;
    };
    const halfOpen = () => {
      let lo = 0;
      let hi = a.length;
      const seen: number[] = [];
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        seen.push(a[mid]);
        if (a[mid] === t) return seen;
        if (a[mid] < t) lo = mid + 1; else hi = mid;
      }
      return seen;
    };
    const seen = closed(false);
    const src = `def search(a, t):\n    lo, hi = 0, len(a) - 1\n    seen = []\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        seen.append(a[mid])\n        if a[mid] == t:\n            return seen\n        if a[mid] < t:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return seen\n\nprint(search(${pyList(a)}, ${t}))`;
    return draft(this.id, "binary-search", [a, t], {
      stem: `What does this print?\n${fence(src)}`,
      correct: pyList(seen),
      wrong: [pyList(closed(true)), pyList(halfOpen()), seen.length > 1 ? pyList(seen.slice(0, -1)) : "", pyList(seen.slice().reverse()), pyList(a.filter((x) => x <= t).slice(-3))],
      explanation: `The search probes the middle (rounded down), then keeps the half that can still hold ${t}. ${a.includes(t) ? `It stops when it hits ${t}.` : `${t} is not in the list, so it stops when lo passes hi.`}`,
      py: src,
    });
  },
};

const boundFill: DsaFamily = {
  id: "bound-fill-line",
  make(r) {
    const upper = r.bool();
    const blankCond = r.bool();
    const a = sortNum(arr(r, r.int(5, 8), 1, 9));
    const t = r.pick(a);
    const op = upper ? "<=" : "<";
    const want = a.filter((x) => (upper ? x <= t : x < t)).length;
    const condLine = `if a[mid] ${op} t:`;
    const lines = ["def bound(a, t):", "    lo, hi = 0, len(a)", "    while lo < hi:", "        mid = (lo + hi) // 2", `        ${condLine}`, "            lo = mid + 1", "        else:", "            hi = mid", "    return lo"];
    const shown = lines.slice();
    if (blankCond) shown[4] = "        ______"; else shown[7] = "            ______";
    const correct = blankCond ? condLine : "hi = mid";
    const wrong = blankCond
      ? ["<", "<=", ">", ">="].filter((o) => o !== op).map((o) => `if a[mid] ${o} t:`)
      : ["hi = mid - 1", "lo = mid", "return mid"];
    const goal = upper ? `> t` : `>= t`;
    const py = `${lines.join("\n")}\n\na = ${pyList(a)}\nfor t in range(0, 11):\n    assert bound(a, t) == sum(1 for x in a if x ${op} t)\nassert bound(a, ${t}) == ${want}\nprint(${JSON.stringify(correct)})`;
    return draft(this.id, "binary-search", [upper, blankCond, a, t], {
      stem: `bound(a, t) should return the index of the first element in the sorted list a that is ${goal} (or len(a) if there is none). For example, bound(${pyList(a)}, ${t}) should return ${want}. Which line fills the blank?\n${fence(shown.join("\n"))}`,
      correct,
      wrong,
      explanation: blankCond
        ? `Every element ${upper ? "<= t" : "< t"} must be skipped, so lo moves past mid exactly when a[mid] ${op} t; the range [lo, hi) then closes on the first element ${goal}.`
        : `When a[mid] is ${goal.replace(" t", "")} t, mid itself may be the answer, so it must stay in [lo, hi): set hi = mid. hi = mid - 1 can skip it and lo = mid can loop forever.`,
      py,
    });
  },
};

// ---------- linked lists ----------

const llDrop: DsaFamily = {
  id: "ll-remove-nth-from-end",
  make(r) {
    const vals = r.sample(range(1, 30), r.int(5, 7));
    const n = r.int(1, vals.length);
    const without = (i: number) => (i >= 0 && i < vals.length ? vals.filter((_, j) => j !== i).join(" -> ") : "");
    const len = vals.length;
    const src = `def drop(head, n):\n    dummy = Node(0, head)\n    fast = slow = dummy\n    for _ in range(n):\n        fast = fast.next\n    while fast.next:\n        fast, slow = fast.next, slow.next\n    slow.next = slow.next.next\n    return dummy.next`;
    const py = `class Node:\n    def __init__(self, val, nxt=None):\n        self.val, self.next = val, nxt\n\n${src}\n\nhead = None\nfor v in reversed(${pyList(vals)}):\n    head = Node(v, head)\nnode, out = drop(head, ${n}), []\nwhile node:\n    out.append(str(node.val))\n    node = node.next\nprint(" -> ".join(out))`;
    return draft(this.id, "linked-list", [vals, n], {
      stem: `Node(val, next) is a singly linked list node and head is the list ${vals.join(" -> ")}. Which list does drop(head, ${n}) return?\n${fence(src)}`,
      correct: without(len - n),
      wrong: [without(n - 1), without(len - n - 1), without(len - n + 1), vals.join(" -> ")],
      explanation: `fast starts ${n} node(s) ahead of slow, so when fast reaches the last node slow sits just before the ${n}th node from the end, which is ${vals[len - n]}. The dummy node lets this work even when the head is removed.`,
      py,
    });
  },
};

// ---------- sorting ----------

const SORT_SRC = {
  bubble: `def passes(a, p):\n    n = len(a)\n    for i in range(p):\n        for j in range(n - 1 - i):\n            if a[j] > a[j + 1]:\n                a[j], a[j + 1] = a[j + 1], a[j]\n    return a`,
  selection: `def passes(a, p):\n    for i in range(p):\n        m = i\n        for j in range(i + 1, len(a)):\n            if a[j] < a[m]:\n                m = j\n        a[i], a[m] = a[m], a[i]\n    return a`,
  insertion: `def passes(a, p):\n    for i in range(1, p + 1):\n        x = a[i]\n        j = i - 1\n        while j >= 0 and a[j] > x:\n            a[j + 1] = a[j]\n            j -= 1\n        a[j + 1] = x\n    return a`,
};
type SortAlgo = keyof typeof SORT_SRC;
function sortPasses(algo: SortAlgo, input: number[], p: number): number[] {
  const a = input.slice();
  const n = a.length;
  if (algo === "bubble") {
    for (let i = 0; i < p; i++) for (let j = 0; j < n - 1 - i; j++) if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]];
  } else if (algo === "selection") {
    for (let i = 0; i < p; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) if (a[j] < a[m]) m = j;
      [a[i], a[m]] = [a[m], a[i]];
    }
  } else {
    for (let i = 1; i <= p; i++) {
      const x = a[i];
      let j = i - 1;
      while (j >= 0 && a[j] > x) { a[j + 1] = a[j]; j--; }
      a[j + 1] = x;
    }
  }
  return a;
}

const sortPassFamily: DsaFamily = {
  id: "sort-passes",
  make(r) {
    const algo = r.pick(["bubble", "selection", "insertion"] as const);
    const a = r.sample(range(1, 30), r.int(6, 7));
    const p = r.int(1, 3);
    const got = sortPasses(algo, a, p);
    if (same(got, sortNum(a)) || same(got, a)) throw new Error("trivial");
    const others = (["bubble", "selection", "insertion"] as const).filter((x) => x !== algo).map((x) => pyList(sortPasses(x, a, p)));
    const src = `${SORT_SRC[algo]}\n\nprint(passes(${pyList(a)}, ${p}))`;
    const what = { bubble: "bubble sort: each pass swaps neighbours and carries the largest remaining value to the end", selection: "selection sort: each pass swaps the smallest remaining value into position i", insertion: "insertion sort: each pass inserts the next value into the sorted prefix" }[algo];
    return draft(this.id, "sorting", [algo, a, p], {
      stem: `What does this print?\n${fence(src)}`,
      correct: pyList(got),
      wrong: [...others, pyList(sortPasses(algo, a, p + 1)), pyList(sortPasses(algo, a, Math.max(p - 1, 0))), pyList(sortNum(a))],
      explanation: `This is ${p} ${p === 1 ? "pass" : "passes"} of ${what}.`,
      py: src,
    });
  },
};

const NAMES = ["ann", "bob", "cal", "dee", "eve", "fay", "gus", "hal", "ivy", "jon", "kim", "lee"];

const stableSort: DsaFamily = {
  id: "stable-sort-key",
  make(r) {
    const names = r.sample(NAMES, r.int(5, 6));
    const scores = names.map(() => r.int(1, 4));
    if (new Set(scores).size === scores.length) throw new Error("no ties");
    const form = r.pick(["asc", "neg", "rev"] as const);
    const people = names.map((n, i) => [n, scores[i]] as const);
    const byScore = (desc: boolean) => people.slice().sort((x, y) => (desc ? y[1] - x[1] : x[1] - y[1])).map((p) => p[0]);
    const desc = form !== "asc";
    const got = byScore(desc);
    const flipped = byScore(!desc).reverse(); // same direction, ties reversed
    const alpha = people.slice().sort((x, y) => (desc ? y[1] - x[1] : x[1] - y[1]) || x[0].localeCompare(y[0])).map((p) => p[0]);
    const key = { asc: "key=lambda p: p[1]", neg: "key=lambda p: -p[1]", rev: "key=lambda p: p[1], reverse=True" }[form];
    const src = `people = [${people.map(([n, s]) => `('${n}', ${s})`).join(", ")}]\norder = sorted(people, ${key})\nprint([name for name, _ in order])`;
    return draft(this.id, "sorting", [names, scores, form], {
      stem: `What does this print?\n${fence(src)}`,
      correct: pyList(got),
      wrong: [pyList(flipped), pyList(alpha), pyList(byScore(!desc)), pyList(names), pyList(got.slice().reverse())],
      explanation: `Python's sort is stable: people with equal scores keep their original order${form === "rev" ? ", even with reverse=True" : ""}. Only the score decides the rest, ${desc ? "highest first" : "lowest first"}.`,
      py: src,
    });
  },
};

// ---------- recursion ----------

const recSplit: DsaFamily = {
  id: "recursion-split",
  make(r) {
    const s = r.sample("abcdefghijklmnopqrstuvwxyz".split(""), r.int(5, 9)).join("");
    const k = r.int(2, 3);
    const front = r.bool();
    const f = (x: string, kk: number, fr: boolean): string =>
      x.length <= kk ? x : fr ? f(x.slice(kk), kk, fr) + x.slice(0, kk) : x.slice(-kk) + f(x.slice(0, -kk), kk, fr);
    const got = f(s, k, front);
    const body = front ? `return f(s[${k}:]) + s[:${k}]` : `return s[-${k}:] + f(s[:-${k}])`;
    const src = `def f(s):\n    if len(s) <= ${k}:\n        return s\n    ${body}\n\nprint(f('${s}'))`;
    return draft(this.id, "recursion", [s, k, front], {
      stem: `What does this print?\n${fence(src)}`,
      correct: got,
      wrong: [s.split("").reverse().join(""), f(s, k, !front), f(s, k === 2 ? 3 : 2, front), f(s, 1, front), s],
      explanation: front
        ? `Each call moves the first ${k} characters behind the result for the rest, so the ${k}-character chunks come out in reverse order while each chunk keeps its own order.`
        : `Each call puts the last ${k} characters in front of the result for the rest, so the ${k}-character chunks from the end come first while each chunk keeps its own order.`,
      py: src,
    });
  },
};

// ---------- trees ----------

interface TNode { val: number; left: TNode | null; right: TNode | null }
function bst(vals: number[]): TNode {
  const root: TNode = { val: vals[0], left: null, right: null };
  for (const v of vals.slice(1)) {
    let cur = root;
    for (;;) {
      const side = v < cur.val ? "left" : "right";
      if (!cur[side]) { cur[side] = { val: v, left: null, right: null }; break; }
      cur = cur[side]!;
    }
  }
  return root;
}
const pre = (n: TNode | null): number[] => (n ? [n.val, ...pre(n.left), ...pre(n.right)] : []);
const ino = (n: TNode | null): number[] => (n ? [...ino(n.left), n.val, ...ino(n.right)] : []);
const post = (n: TNode | null): number[] => (n ? [...post(n.left), ...post(n.right), n.val] : []);
function level(root: TNode): number[] {
  const out: number[] = [];
  const q = [root];
  while (q.length) {
    const n = q.shift()!;
    out.push(n.val);
    if (n.left) q.push(n.left);
    if (n.right) q.push(n.right);
  }
  return out;
}

const WALK = {
  pre: `def walk(node):\n    if node is None:\n        return []\n    return [node.val] + walk(node.left) + walk(node.right)`,
  post: `def walk(node):\n    if node is None:\n        return []\n    return walk(node.left) + walk(node.right) + [node.val]`,
  level: `from collections import deque\n\ndef walk(root):\n    out, q = [], deque([root])\n    while q:\n        node = q.popleft()\n        out.append(node.val)\n        if node.left:\n            q.append(node.left)\n        if node.right:\n            q.append(node.right)\n    return out`,
};

const bstTraversal: DsaFamily = {
  id: "bst-traversal",
  make(r) {
    const vals = r.sample(range(1, 50), r.int(6, 8));
    const kind = r.pick(["pre", "post", "level"] as const);
    const root = bst(vals);
    const all = { pre: pre(root), post: post(root), level: level(root) };
    const got = all[kind];
    const py = `class Node:\n    def __init__(self, val):\n        self.val, self.left, self.right = val, None, None\n\ndef insert(node, v):\n    if node is None:\n        return Node(v)\n    if v < node.val:\n        node.left = insert(node.left, v)\n    else:\n        node.right = insert(node.right, v)\n    return node\n\n${WALK[kind]}\n\nroot = None\nfor v in ${pyList(vals)}:\n    root = insert(root, v)\nprint(walk(root))`;
    const name = { pre: "a preorder (node, left, right)", post: "a postorder (left, right, node)", level: "a level-order (breadth-first)" }[kind];
    return draft(this.id, "trees", [vals, kind], {
      stem: `The values ${pyList(vals)} are inserted in that order into an empty binary search tree (smaller values go left). What does walk(root) return?\n${fence(WALK[kind])}`,
      correct: pyList(got),
      wrong: [...(["pre", "post", "level"] as const).filter((x) => x !== kind).map((x) => pyList(all[x])), pyList(ino(root)), pyList(got.slice().reverse())],
      explanation: `walk is ${name} traversal. ${vals[0]} is the root, and each later value follows the BST rule down to its place.`,
      py,
    });
  },
};

// ---------- complexity ----------

interface Shape { body: (c: number, k: number, acc: string, inc: string) => string; answer: string; wrong: string[]; why: string; usesK?: boolean }
const SHAPES: Shape[] = [
  { body: (c, _k, acc, inc) => `i = 1\n    while i < n:\n        ${acc} += ${inc}\n        i *= ${c}`, answer: "O(log n)", wrong: ["O(n)", "O(n log n)", "O(sqrt n)"], why: "i is multiplied by a constant each step, so the loop runs about log n times." },
  { body: (c, _k, acc, inc) => `for i in range(n):\n        j = 1\n        while j < n:\n            ${acc} += ${inc}\n            j *= ${c}`, answer: "O(n log n)", wrong: ["O(n^2)", "O(n)", "O(log n)"], why: "The outer loop runs n times and the inner loop multiplies j each step, so it runs about log n times per outer step." },
  { body: (c, _k, acc, inc) => `for i in range(n):\n        for j in range(i, n, ${c}):\n            ${acc} += ${inc}`, answer: "O(n^2)", wrong: ["O(n log n)", "O(n)", "O(n^3)"], why: "The inner loop runs about (n - i) / c times; summed over i that is about n^2 / (2c), and the constant c does not change the order." },
  { body: (c, _k, acc, inc) => `i = 0\n    while i * i < n:\n        ${acc} += ${inc}\n        i += ${c}`, answer: "O(sqrt n)", wrong: ["O(log n)", "O(n)", "O(n log n)"], why: "The loop stops once i reaches sqrt(n), and i grows by a constant each step." },
  { body: (c, k, acc, inc) => `for i in range(0, n, ${c}):\n        for j in range(${k}):\n            ${acc} += ${inc}`, answer: "O(n)", wrong: ["O(n^2)", "O(n log n)", "O(log n)"], why: "The outer loop runs n / c times and the inner loop a fixed number of times, so the work is a constant times n.", usesK: true },
  { body: (c, _k, acc, inc) => `i = n\n    while i > 0:\n        for j in range(i):\n            ${acc} += ${inc}\n        i //= ${c}`, answer: "O(n)", wrong: ["O(n log n)", "O(log n)", "O(n^2)"], why: "The inner loop runs n + n/c + n/c^2 + ... times, a geometric sum that stays below a constant times n." },
  { body: (_c, k, acc, inc) => `for i in range(n):\n        for j in range(n):\n            for m in range(${k}):\n                ${acc} += ${inc}`, answer: "O(n^2)", wrong: ["O(n^3)", "O(n log n)", "O(n)"], why: "The two outer loops run n times each and the innermost a fixed number of times, so the work is a constant times n^2.", usesK: true },
  { body: (c, _k, acc, inc) => `for i in range(1, n):\n        j = i\n        while j > 0:\n            ${acc} += ${inc}\n            j //= ${c}`, answer: "O(n log n)", wrong: ["O(n^2)", "O(n)", "O(log n)"], why: "For each of the n values of i, the inner loop divides j by a constant until it hits 0, which takes about log i steps." },
  { body: (c, _k, acc, inc) => `for i in range(n):\n        for j in range(i):\n            for m in range(0, j, ${c}):\n                ${acc} += ${inc}`, answer: "O(n^3)", wrong: ["O(n^2)", "O(n^2 log n)", "O(n log n)"], why: "Three nested loops each bounded by n give about n^3 / (6c) steps; the constant step c does not change the order." },
];

const complexity: DsaFamily = {
  id: "loop-complexity",
  make(r) {
    const si = r.int(0, SHAPES.length - 1);
    const sh = SHAPES[si];
    const c = r.int(2, 5);
    const k = sh.usesK ? r.int(2, 20) : 0;
    const acc = r.pick(["total", "count", "steps"]);
    const inc = r.pick(["1", "i"]);
    const fn = r.pick(["work", "run", "tally"]);
    const src = `def ${fn}(n):\n    ${acc} = 0\n    ${sh.body(c, k, acc, inc)}\n    return ${acc}`;
    return draft(this.id, "complexity", [si, c, k, acc, inc, fn], {
      stem: `What is the time complexity of ${fn}(n)?\n${fence(src)}`,
      correct: sh.answer,
      wrong: sh.wrong,
      explanation: sh.why,
      py: `print(${JSON.stringify(sh.answer)})`,
    });
  },
};

export const MEDIUM_FAMILIES: DsaFamily[] = [
  twoSum,
  prefixCount,
  pairCount,
  dedupe,
  windowMax,
  shortestSum,
  rpnStack,
  queueRotate,
  bsTrace,
  boundFill,
  llDrop,
  sortPassFamily,
  stableSort,
  recSplit,
  bstTraversal,
  complexity,
];
