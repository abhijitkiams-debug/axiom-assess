import { Suspense } from "react";
import Link from "next/link";
import LoginForm from "./LoginForm";
import { Logo } from "@/components/Logo";

export const metadata = { title: "Sign in" };
// Read SHOW_DEMO_ACCOUNTS per request, not at build time (specs/bugs/login-demo-static).
export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="grain absolute inset-0" />
        <div className="absolute -right-24 top-1/3 h-96 w-96 rounded-full bg-brand-600/30 blur-3xl" />
        <Link href="/" className="relative"><Logo light /></Link>
        <div className="relative max-w-md">
          <p className="font-display text-4xl font-medium leading-tight">Hire for how people think.</p>
          <p className="mt-6 text-sm text-ink-300">A different set of questions for everyone. Every flag checked by a person.</p>
        </div>
        <div className="relative text-xs text-ink-400">© {new Date().getFullYear()} Axiom Assess</div>
      </aside>
      <section className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden"><Logo /></div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Sign in</h1>
          <p className="mb-8 mt-2 text-sm text-ink-500">Use the email or login ID you were sent.</p>
          <Suspense>
            <LoginForm showDemo={process.env.NODE_ENV !== "production" || process.env.SHOW_DEMO_ACCOUNTS === "1"} />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
