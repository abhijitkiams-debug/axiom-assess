// organisations-not-colleges AC-1: people read "organisation". The code, its addresses and its fields keep "college".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";

/** FR-4: the front page speaks to colleges, and the pilot form offers it as a kind. */
const STAYS = new Set([
  "src/app/page.tsx: Colleges",
  "src/app/page.tsx: Fair, proctored reasoning tests for companies, colleges and schools. Everyone gets different questions. A person checks every flag. Results the moment they finish.",
  "src/lib/pilot.ts: College",
]);

/** Every text in a file that holds the word. */
function texts(file: string, source: string): string[] {
  const out: string[] = [];
  const go = (n: ts.Node) => {
    const text = ts.isJsxText(n) || ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n) ? n.text : "";
    const said = text.replace(/\S+@college\.edu/g, "");
    // Without a space or a capital it is a field, an address or a key; with a quote around a column it is SQL.
    if (/\bcolleges?\b/i.test(said) && (ts.isJsxText(n) || /\bColleges?\b/.test(said) || /\s/.test(said)) && !/\bFROM "/.test(said)) out.push(`${file}: ${text.replace(/\s+/g, " ").trim()}`);
    ts.forEachChild(n, go);
  };
  go(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return out;
}

test("the old word is found wherever a person could read it", () => {
  assert.equal(texts("a.tsx", `const a = <p title="College">your college {n} college{s} {"a college"}</p>, b = \`\${n} colleges\`;`).length, 5);
  assert.deepEqual(texts("a.ts", `import x from "./college"; const a = f.get("college"), b = "/console/colleges", c = "?college=", d = "COLLEGE_ADMIN", e = "asha@college.edu";`), []);
});

test("no screen, message or email says college, except where the spec keeps it", () => {
  const found = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/${f}`).sort().flatMap((f) => texts(f, readFileSync(f, "utf8")));
  assert.deepEqual(found.filter((t) => !STAYS.has(t)), []);
  assert.deepEqual([...STAYS].filter((t) => !found.includes(t)), [], "what stays is still there");
});
