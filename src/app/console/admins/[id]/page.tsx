import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { structureChoices } from "@/lib/people/access";
import { FIXED } from "@/lib/roles/fixed";
import { listRoles, makeStarters } from "@/lib/roles/roles";
import { findUser } from "@/lib/roles/users";
import { resetPassword } from "../../actions";
import { setUserActive } from "../../people-actions";
import { ActionButton } from "@/components/forms";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import { Badge, Card, Facts, fmtDate, PageHeader } from "@/components/ui";
import UserForm, { type RoleChoice } from "@/components/UserForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "User" };

/** "new", or one user. */
export default async function User({ params }: { params: { id: string } }) {
  const me = await requireRole("SUPER_ADMIN"), adding = params.id === "new";
  const user = adding ? null : await findUser(params.id);
  if (!adding && !user) notFound();
  if (adding) await makeStarters(me);
  const [made, organisations, items] = await Promise.all([
    listRoles(), prisma.college.findMany({ where: { OR: [{ active: true }, { id: { in: [...(user?.organisationIds ?? []), user?.collegeId ?? ""] } }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }), structureChoices(user ? [...user.entityIds, ...user.locationIds] : []), // one already given stays in the list when it is retired, or saving would take it away
  ]);
  const roles: RoleChoice[] = [
    ...made.map((r) => ({ value: `made:${r.id}`, name: r.name, made: true, levels: r.levels, ticks: r.ticks })), ...FIXED.map((r) => ({ value: r.key, name: r.name, made: false, opens: r.opens })),
    ...(user?.employee ? [{ value: "EMPLOYEE", name: "Employee only", made: false, opens: "Their own pages, and nothing in the console." }] : []),
  ];
  const mine = user?.id === me.id;
  return (
    <>
      <PageHeader kicker={<Link href="/console/admins" className="hover:underline">Users</Link>} title={user?.name ?? "Add user"} subtitle={user ? undefined : "They get a password from you and choose their own when they first sign in."} />
      {mine ? <Card className="max-w-xl"><p className="text-sm text-ink-700">This is you. Another Company Admin changes your role.</p></Card>
        : <UserForm key={user?.id ?? "new"} user={user ?? undefined} roles={roles} organisations={organisations} entities={items.LEGAL_ENTITY ?? []} locations={items.LOCATION ?? []} />}
      {user && !mine && (
        <Card title="Sign-in" className="mt-6 max-w-xl">
          <Facts rows={[["Status", user.active ? <Badge key="on" tone="green">Active</Badge> : <Badge key="off" tone="red">Deactivated</Badge>], ["Last sign-in", fmtDate(user.lastLoginAt)]]} />
          <div className="mt-4 flex flex-wrap gap-2">
            <ResetPasswordButton action={resetPassword.bind(null, user.id)} />
            <ActionButton action={setUserActive.bind(null, user.id, !user.active)} confirm={user.active ? `Deactivate ${user.name}? They are signed out at once.` : `Activate ${user.name}?`}>{user.active ? "Deactivate" : "Activate"}</ActionButton>
          </div>
        </Card>
      )}
    </>
  );
}
