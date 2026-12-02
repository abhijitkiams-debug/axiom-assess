import Link from "next/link";
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <div className="font-display text-7xl font-semibold text-brand-200">404</div>
      <h1 className="mt-4 font-display text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-ink-500">It may have moved, or you may not have access to it.</p>
      <Link href="/" className="btn-primary mt-6">Go home</Link>
    </main>
  );
}
