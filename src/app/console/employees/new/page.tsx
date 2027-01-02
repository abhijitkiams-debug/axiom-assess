import Link from "next/link";
import { managerChoices, structureChoices } from "@/lib/people/access";
import { requirePeople } from "@/lib/people/guard";
import { ALWAYS, FIELDS } from "@/lib/people/fields";
import { ManagerList, ValueInput } from "@/components/EmployeeFields";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { createEmployee } from "../../employee-actions";

export const dynamic = "force-dynamic";

export default async function NewEmployee() {
  const { viewer } = await requirePeople("EMPLOYEES");
  const [items, people] = await Promise.all([structureChoices(), managerChoices(viewer)]);
  const missing = !items.LEGAL_ENTITY?.length ? "LEGAL_ENTITY" : !items.LOCATION?.length ? "LOCATION" : null;
  return (
    <>
      <PageHeader title="Add a person" subtitle="This makes their record. It gives them no sign-in and sends them nothing." actions={<Link href="/console/employees" className="btn-outline">Back to employees</Link>} />
      {missing ? (
        <Empty title={`Add a ${missing === "LOCATION" ? "location" : "legal entity"} first`} body="Every person belongs to a legal entity and a location." action={<Link href={`/console/structure?kind=${missing}`} className="btn-primary">Set up structure</Link>} />
      ) : (
        <Card className="max-w-3xl">
          <ActionForm action={createEmployee}>
            <ManagerList people={people} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Employee number"><input name="number" className="input" maxLength={32} required autoFocus /><span className="mt-1 block text-xs text-ink-500">It stays with them for good, and is never used again.</span></Field>
              <Field label="Joining date"><input name="joinedOn" type="date" className="input" defaultValue={viewer.today} required /></Field>
              <Field label="Name"><input name="name" className="input" maxLength={120} autoComplete="off" required /></Field>
              <Field label="Work email (optional)"><input name="workEmail" type="email" className="input" maxLength={200} autoComplete="off" /></Field>
              {FIELDS.map((f) => <ValueInput key={f} field={f} choices={{ items, people }} blank={ALWAYS.includes(f) ? "Choose" : "Not set"} required={ALWAYS.includes(f)} />)}
            </div>
            <div className="mt-5"><Submit>Add this person</Submit></div>
          </ActionForm>
        </Card>
      )}
    </>
  );
}
