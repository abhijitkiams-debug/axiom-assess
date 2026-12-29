/** A small company with leave switched on: a reporting line, three patterns of work and one policy each for two entities. */
import { prisma } from "../../src/lib/db";
import { balanceOn } from "../../src/lib/leave/balance";
import { leaveOf } from "../../src/lib/leave/entries";
import type { AskInput } from "../../src/lib/leave/requests";
import { viewerFor } from "../../src/lib/people/access";
import { saveGroup } from "../../src/lib/people/groups";
import { saveHoliday, savePattern, savePolicy, saveRule, saveType, switchPolicy, type RuleInput } from "../../src/lib/time/setup";
import type { peopleDb } from "./people";
import { person } from "./people";

export const NOW = "2027-06-01"; // a Tuesday
export const HR = { id: "admin", today: NOW };
export const RULE: RuleInput = { offered: true, give: "YEARLY", days: 800, workedPer: null, workedAfter: null, canAsk: true, halfDays: true, mostAtOnce: null, noticeDays: 0, documentAfter: null, carry: 0, rest: "LAPSE", lapseDays: null, waitMonths: 0, countsOff: false, forWorking: false };
export type World = { ids: Record<"ceo" | "mira" | "dev" | "bala" | "chitra" | "pune", string>; types: Record<"casual" | "earned" | "sick" | "lieu" | "maternity" | "unpaid", string>; policy: string; beta: string };

export async function leaveWorld(d: Awaited<ReturnType<typeof peopleDb>>): Promise<World> {
  const ceo = await person("Ceo"), mira = await person("Mira", { MANAGER: ceo });
  const ids = { ceo, mira, dev: await person("Dev", { MANAGER: mira }), bala: await person("Bala", { MANAGER: mira }), chitra: await person("Chitra", { MANAGER: mira, DEPARTMENT: "sales" }), pune: await person("Pune", { LEGAL_ENTITY: "beta", LOCATION: "pune" }) };
  for (const [name, role] of [["ceo", "EMPLOYEE"], ["mira", "EMPLOYEE"], ["dev", "EMPLOYEE"], ["bala", "EMPLOYEE"], ["chitra", "EMPLOYEE"], ["pune", "EMPLOYEE"]] as const) {
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "loginId") VALUES ('u-${name}', '${name}', '${role}', 'x', NULL, 'u-${name}')`);
    await d.query(`UPDATE "Employee" SET "userId" = 'u-${name}' WHERE id = '${ids[name]}'`);
  }
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('hr-pune', 'Hr Pune', 'HR', 'x', 'hr@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hr-pune', false, '{beta}', '{}', 'admin', now())`);
  await saveHoliday(HR, null, { locationId: "blr", day: "2027-06-11", name: "Founders’ day", optional: false });
  const type = (name: string, paid = true, priv = false) => saveType(HR, null, { name, paid, private: priv });
  const types = { casual: await type("Casual"), earned: await type("Earned"), sick: await type("Sick"), lieu: await type("Day in lieu"), maternity: await type("Maternity", true, true), unpaid: await type("Unpaid", false) };
  const make = async (name: string, groupId: string | null, casual: number) => {
    const p = await savePolicy(HR, null, { name, groupId, yearMonth: 1, optionalHolidays: 1 });
    await saveRule(HR, p, types.casual, null, { ...RULE, days: casual, mostAtOnce: 3 });
    await saveRule(HR, p, types.earned, null, { ...RULE, give: "MONTHLY", days: 1800, carry: 4500, rest: "ENCASH", noticeDays: 2 });
    await saveRule(HR, p, types.sick, null, { ...RULE, days: 1200, documentAfter: 2 });
    await saveRule(HR, p, types.lieu, null, { ...RULE, give: "HAND", days: 0, lapseDays: 60 });
    await saveRule(HR, p, types.maternity, null, { ...RULE, give: "HAND", days: 18200, canAsk: false, countsOff: true });
    await saveRule(HR, p, types.unpaid, null, { ...RULE, give: "NONE", days: 0 });
    await switchPolicy({ ...HR, today: "2026-12-25" }, p, "2027-01-01");
    return p;
  };
  const group = await saveGroup(HR, null, { name: "Beta", rules: { LEGAL_ENTITY: ["beta"] } });
  const beta = await make("Beta", group, 1200), policy = await make("Everyone", null, 800);
  return { ids, types, policy, beta };
}
export const saturdays = async () => savePattern(HR, null, { name: "Saturday mornings", groupId: await saveGroup(HR, null, { name: "Sales", rules: { DEPARTMENT: ["sales"] } }), forAll: false, startsOn: "2027-01-04", days: [2, 2, 2, 2, 2, 1, 0] });
export const as = (name: string, today = NOW) => viewerFor({ id: `u-${name}`, role: "EMPLOYEE", email: null as unknown as string }, today);
export const admin = (today = NOW) => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "asha@example.test" }, today);
export const hrPune = (today = NOW) => viewerFor({ id: "hr-pune", role: "HR", email: "hr@example.test" }, today);
let n = 0;
export const form = (typeId: string, fromDay: string, toDay = fromDay, more: Partial<AskInput> = {}): AskInput => ({ typeId, fromDay, toDay, fromHalf: false, toHalf: false, restUnpaid: false, note: "", formKey: `form-${++n}`, ...more });
export const left = async (id: string, typeId: string, day = NOW) => {
  const l = (await leaveOf(prisma, [id], day)).get(id)!;
  return balanceOn(l.person, l.entries, day).get(typeId) ?? 0;
};
