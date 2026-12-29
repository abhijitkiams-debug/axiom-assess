import { notFound } from "next/navigation";
import { STATE_LABEL } from "@/lib/attendance/day";
import { lieuOffered } from "@/lib/attendance/fixes";
import { myAttendance } from "@/lib/attendance/marks";
import { fixesOf, placesOf } from "@/lib/attendance/views";
import { addDays, isDay, showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { DayFacts, Days, Fixes } from "@/components/AttendanceView";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import MarkButton from "@/components/MarkButton";
import Opened from "@/components/Opened";
import { Card, Field, PageHeader } from "@/components/ui";
import { askCorrection, askDayBack, cancelCorrection } from "../attendance-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Attendance" };

/** One's own attendance: the button, today, this week and what is missing (time-and-exit FR-C2). */
export default async function MyAttendance({ searchParams: s }: { searchParams: { day?: string } }) {
  const { viewer, id } = await requireEmployee();
  const me = await myAttendance(viewer);
  if (!me) notFound();
  const { today, week, missing } = me, on = isDay(s.day) && s.day <= viewer.today ? s.day : null;
  const [places, fixes, lieu] = await Promise.all([placesOf(week, false), fixesOf(id, addDays(viewer.today, -62), viewer.today), lieuOffered(viewer)]);
  // A plain link: with a soft one the page would lose the way it was loaded, and location with it.
  const correct = (day: string) => <a href={`/my/attendance?day=${day}`} className="btn-ghost btn-sm">Correct<span className="sr-only"> {showDay(day)}</span></a>;
  const ask = (
    <Card title="Ask to correct a day">
      <ActionForm key={on} action={askCorrection} className="space-y-4">
        <Field label="Day"><input type="date" name="day" className="input" min={addDays(viewer.today, -62)} max={viewer.today} defaultValue={on ?? ""} required /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="In"><input type="time" name="inAt" className="input" required /></Field>
          <Field label="Out"><input type="time" name="outAt" className="input" required /></Field>
        </div>
        <p className="text-xs text-ink-500">An Out before the In counts as the next day.</p>
        <Field label="What happened" hint="Whoever answers reads this. Your first marks stay as they were."><textarea name="reason" className="input" rows={2} maxLength={500} required /></Field>
        <Submit pending="Asking…">Ask</Submit>
      </ActionForm>
    </Card>
  );
  return (
    <>
      <PageHeader title="Attendance" />
      <div className="grid items-start gap-6 md:grid-cols-[1.3fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Card title={today.day === viewer.today ? `Today, ${showDay(today.day)}` : `The shift of ${showDay(today.day)}`}>
            <div className="space-y-4">
              <div className="space-y-1 text-sm"><p className="font-display text-2xl font-semibold">{today.state !== "OPEN" ? STATE_LABEL[today.state] : me.next === "OUT" ? "You’re in" : today.marks.length ? "You’re out" : "Not in yet"}</p><DayFacts d={today} places={places} /></div>
              <MarkButton who={id} next={me.next} place={me.place} />
              {!me.next && <p className="text-sm text-ink-500">{today.rule?.way === "FILE" ? "Your attendance comes from a device at work. HR brings it in." : "You don’t mark attendance today."}</p>}
              {me.next && <p className="text-xs text-ink-500">{me.place
                ? "The time and your location are kept when you press the button, and at no other time. HR sees the place; your manager only when it is outside every work site. The place is deleted after 90 days."
                : "The time is kept when you press the button. HR and your managers see it. Where you are is not asked for."}</p>}
            </div>
          </Card>
          {missing.length > 0 && <Card title={`Missing in the last month: ${missing.length} ${missing.length === 1 ? "day" : "days"}`} pad={false}><Days days={missing} end={(d) => !d.asked && correct(d.day)} /></Card>}
          <Card title="The last seven days" pad={false}><Days days={week} places={places} end={(d) => d.rule && !d.asked && d.state !== "OPEN" && correct(d.day)} /></Card>
        </div>
        <div className="min-w-0 space-y-6">
          {on ? <Opened key={on}>{ask}</Opened> : ask}
          {lieu.length > 0 && (
            <Card title="A day back for working on a day off">
              <ActionForm action={askDayBack} className="space-y-4">
                <Field label="Day you worked"><input type="date" name="day" className="input" min={addDays(viewer.today, -62)} max={viewer.today} required /></Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="How much"><select name="amount" className="input"><option value="100">A whole day</option><option value="50">Half a day</option></select></Field>
                  <Field label="As"><select name="typeId" className="input">{lieu.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
                </div>
                <Field label="Why you worked"><textarea name="reason" className="input" rows={2} maxLength={500} required /></Field>
                <Submit pending="Asking…">Ask</Submit>
              </ActionForm>
            </Card>
          )}
          {fixes.length > 0 && <Fixes title="My requests" rows={fixes} end={(f) => f.state === "WAITING" && <ActionButton action={cancelCorrection.bind(null, f.id)} className="btn-ghost btn-sm">Cancel<span className="sr-only"> {showDay(f.day)}</span></ActionButton>} />}
        </div>
      </div>
    </>
  );
}
