import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { homeFor } from "@/lib/session";
import { Logo } from "@/components/Logo";
import { ActionForm, Submit } from "@/components/forms";
import { changePassword } from "../actions";

export const metadata = { title: "Change password" };

export default async function ChangePassword() {
  const s = await getSession();
  if (!s) redirect("/login");
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm">
        <Logo />
        <h1 className="mt-10 font-display text-3xl font-semibold tracking-tight">{s.mustChangePassword ? "Set your password" : "Change password"}</h1>
        <p className="mb-8 mt-2 text-sm text-ink-500">
          {s.mustChangePassword ? "You signed in with a temporary password. Choose a new one to continue." : `Signed in as ${s.email ?? s.name}.`}
        </p>
        <ActionForm action={changePassword} className="space-y-4">
          <div><label className="label" htmlFor="current">{s.mustChangePassword ? "Temporary password" : "Current password"}</label><input id="current" name="current" type="password" autoComplete="current-password" className="input" required /></div>
          <div><label className="label" htmlFor="next">New password</label><input id="next" name="next" type="password" autoComplete="new-password" className="input" minLength={10} required /><span className="mt-1 block text-xs text-ink-400">At least 10 characters, with a letter and a number.</span></div>
          <div><label className="label" htmlFor="confirm">Confirm new password</label><input id="confirm" name="confirm" type="password" autoComplete="new-password" className="input" required /></div>
          <Submit className="btn-primary w-full py-3">Save password</Submit>
        </ActionForm>
        {!s.mustChangePassword && <a href={homeFor(s.role)} className="mt-4 block text-center text-sm text-ink-500 hover:text-ink-800">Cancel</a>}
      </div>
    </main>
  );
}
