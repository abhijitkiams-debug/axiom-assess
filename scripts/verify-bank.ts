import { buildBank, BANK_SIZE, CATEGORIES } from "../src/lib/bank";

const t0 = Date.now();
const bank = buildBank(undefined, (c, n) => console.log(`  ${c.padEnd(22)} ${n}`));
const byCat = Object.fromEntries(CATEGORIES.map((c) => [c, bank.filter((q) => q.category === c).length]));
const answerPos: Record<string, number> = {};
for (const q of bank) answerPos[q.answer] = (answerPos[q.answer] ?? 0) + 1;
console.log(`\nGenerated ${bank.length}/${BANK_SIZE} questions in ${Date.now() - t0} ms`);
console.log("By category:", byCat);
console.log("Answer position spread:", answerPos);
const sig = new Set(bank.map((q) => q.stem + JSON.stringify(q.figure ?? null)));
console.log("Unique stems+figures:", sig.size);
if (process.argv.includes("--sample")) {
  for (const c of CATEGORIES) for (const d of [1, 3, 5]) {
    const q = bank.find((x) => x.category === c && x.difficulty === d)!;
    console.log(`\n--- ${q.code} (${c} d${d})\n${q.stem}\n${q.options.map((o) => `  ${o.id}) ${o.text ?? "[figure]"}${o.id === q.answer ? "  ✓" : ""}`).join("\n")}\n  → ${q.explanation}`);
  }
}
if (bank.length !== BANK_SIZE) process.exit(1);
