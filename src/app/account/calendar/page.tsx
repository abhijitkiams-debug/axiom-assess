import { notFound, redirect } from "next/navigation";
import { getSession, signedOut } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { homeFor } from "@/lib/session";
import { Logo } from "@/components/Logo";
import { ActionButton } from "@/components/forms";
import { googleConfigured } from "@/lib/google-calendar";
import { CALENDAR_ROLES } from "@/lib/calendar-server";
import { disconnectCalendar } from "@/app/console/interview-actions";

export const metadata = { title: "Google Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: { connected?: string; error?: string } }) {
  const s = await getSession();
  if (!s) signedOut();
  if (s.mustChangePassword) redirect("/account/password");
  if (!(CALENDAR_ROLES as readonly string[]).includes(s.role)) notFound();
  const c = await prisma.calendarConnection.findUnique({ where: { userId: s.id }, select: { googleEmail: true, revokedAt: true } });
  const ready = googleConfigured();
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm">
        <Logo />
        <h1 className="mt-10 font-display text-3xl font-semibold tracking-tight">Google Calendar</h1>
        <p className="mb-6 mt-2 text-sm text-ink-500">HR books your interviews into your Google Calendar, with a Meet link, at times you&apos;re free.</p>
        {searchParams.connected && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Google Calendar connected.</p>}
        {searchParams.error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Couldn&apos;t connect Google Calendar. Try again.</p>}
        {!ready ? (
          <p className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">Google Calendar isn&apos;t set up on this server yet. Ask the Company Admin to set it up.</p>
        ) : c && !c.revokedAt ? (
          <div className="space-y-4">
            <p className="text-sm">Connected as <span className="font-semibold">{c.googleEmail}</span>.</p>
            <ActionButton action={disconnectCalendar} confirm="Disconnect Google Calendar? HR can't book new interviews with you until you connect again.">Disconnect calendar</ActionButton>
          </div>
        ) : (
          <div className="space-y-4">
            {c?.revokedAt && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Your Google Calendar is disconnected. Connect it again so HR can book interviews with you.</p>}
            <a href="/api/google/oauth/start" className="btn-primary block w-full py-3 text-center">Connect Google Calendar</a>
            <p className="text-xs text-ink-400">The app uses this access only to check when you&apos;re busy and to add, move or remove the interviews HR books.</p>
          </div>
        )}
        <a href={homeFor(s.role)} className="mt-6 block text-center text-sm text-ink-500 hover:text-ink-800">Back to overview</a>
      </div>
    </main>
  );
}
