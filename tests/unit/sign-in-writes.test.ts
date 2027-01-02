// offer-and-join task 7: a letter sits behind a candidate's sign-in, so every place that can change one is listed here with what guards it.
// A new place fails this test until someone has decided what guards it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
/** The exported or plain function each write sits in. */
const WRITE = /passwordChangedAt: new Date\(\)|active: !target\.active|user\.(update|updateMany|upsert)\(|UPDATE "User"/;
const found = files("src").flatMap((f) => {
  let fn = "";
  return readFileSync(f, "utf8").split("\n").flatMap((l) => { fn = l.match(/^(?:export )?(?:async )?(?:function|const) (\w+)/)?.[1] ?? fn; return WRITE.test(l) ? [`${f.replace("src/", "")} ${fn}`] : []; });
});

const GUARDED: Record<string, string> = {
  "app/console/actions.ts toggleUser": "signInsKept",
  "app/console/actions.ts resetPassword": "signInsKept",
  "app/console/actions.ts runImport": "signInsKept",
  "app/console/actions.ts resettable": "signInsKept", // applyResets only ever gets what resettable let through
  "app/console/actions.ts applyResets": "signInsKept", // asked again, since hashing takes minutes
  "lib/people/signins.ts giveSignIns": "behindOffer",
  "lib/openings/deciding.ts moveOne": "behindOffer",
  "lib/people/signins.ts linkSignIn": "behindOffer",
  "lib/field/people.ts rename": "behindOffer",
};
const OTHERWISE: Record<string, string> = {
  "lib/openings/password.ts choosePassword": "one's own: only an account this application made, never signed in to, and through reaches, which asks behindOffer",
  "lib/plan/run.ts enter": "a new account, with a password that opens nothing",
  "lib/offers/offers.ts approve": "makes a temporary password stop working, and gives nobody a new one",
  "app/console/actions.ts updateRolesOnly": "roles only",
  "app/account/actions.ts changePassword": "one's own",
  "app/api/auth/login/route.ts signIn": "last sign-in time",
  "app/console/people-actions.ts setUserActive": "staff, never a candidate (staffChangeAllowed)",
  "lib/roles/users.ts saveUser": "staff or an employee, never a candidate (staffChangeAllowed)",
  "lib/people/changes.ts followDetails": "accounts of role EMPLOYEE only",
  "lib/people/signins.ts secrets": "makes passwords, saves none",
  "lib/exit/access.ts shut": "switches a leaver's account off and gives nobody a way in; HR who manage the leaver, a Company Admin's only by a Company Admin",
  "lib/people/signins.ts stopSignIn": "switches off accounts of role EMPLOYEE only",
};

test("a private link sets no password once an offer is there", () => {
  const src = readFileSync("src/lib/openings/password.ts", "utf8");
  assert.match(src.slice(src.indexOf("async function reaches"), src.indexOf("\n}\n", src.indexOf("async function reaches"))), /behindOffer/);
});

test("every place that can change a sign-in is known and guarded", () => {
  assert.deepEqual([...new Set(found)].filter((x) => !(x in GUARDED) && !(x in OTHERWISE)), []);
  for (const [where, guard] of Object.entries(GUARDED)) {
    const [f, fn] = where.split(" ");
    const src = readFileSync(`src/${f}`, "utf8");
    const from = src.search(new RegExp(`^(export )?async function ${fn}\\b`, "m"));
    assert.ok(from >= 0, where);
    assert.ok(src.slice(from, src.indexOf("\n}\n", from)).includes(guard), `${where} asks ${guard}`);
  }
});
