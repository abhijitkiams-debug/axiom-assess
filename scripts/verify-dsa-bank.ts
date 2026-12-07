// dsa-lld-bank AC-3: run every generated Python snippet and compare its output to the stored answer.
// Usage: npm run bank:verify-dsa   (needs python3 on PATH; exits 1 on any mismatch)
import { execFileSync } from "child_process";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { buildDsaBank } from "../src/lib/bank/dsa";

const t0 = Date.now();
const bank = buildDsaBank();
const bySection: Record<string, number> = {};
const letters: Record<string, number> = {};
for (const q of bank) {
  bySection[`${q.section} v${q.variant}`] = (bySection[`${q.section} v${q.variant}`] ?? 0) + 1;
  letters[`${q.section} ${q.answer}`] = (letters[`${q.section} ${q.answer}`] ?? 0) + 1;
}
console.log(`Generated ${bank.length} questions in ${Date.now() - t0} ms`, bySection, letters);

const jobs = bank.filter((q) => q.section !== "LLD").map((q) => ({ code: q.code, py: q.py ?? "", expected: q.options.find((o) => o.id === q.answer)!.text }));
const missing = jobs.filter((j) => !j.py);
const dir = mkdtempSync(join(tmpdir(), "dsa-verify-"));
writeFileSync(join(dir, "jobs.json"), JSON.stringify(jobs));
const runner = `
import json, io, sys, contextlib
jobs = json.load(open(sys.argv[1]))
bad = []
for j in jobs:
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            exec(compile(j["py"], j["code"], "exec"), {"__name__": "__main__"})
        got = buf.getvalue().strip()
    except Exception as e:
        got = "EXCEPTION: %r" % e
    if got != j["expected"].strip():
        bad.append({"code": j["code"], "expected": j["expected"], "got": got[:200]})
print(json.dumps({"ran": len(jobs), "bad": bad}))
`;
writeFileSync(join(dir, "run.py"), runner);
const res = JSON.parse(execFileSync("python3", ["-I", join(dir, "run.py"), join(dir, "jobs.json")], { encoding: "utf8", maxBuffer: 64 << 20 })) as { ran: number; bad: { code: string; expected: string; got: string }[] };
console.log(`Python: ran ${res.ran}, mismatches ${res.bad.length}, DSA questions without py ${missing.length}`);
for (const b of res.bad.slice(0, 20)) console.log(`  ${b.code}: expected ${JSON.stringify(b.expected)} got ${JSON.stringify(b.got)}`);
if (res.bad.length || missing.length) process.exit(1);
