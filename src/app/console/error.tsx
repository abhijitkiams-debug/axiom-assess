"use client";
import { Card } from "@/components/ui";

/** Shown in place of a console page that failed. The menu stays. */
export default function ConsoleError({ reset }: { reset: () => void }) {
  return (
    <Card>
      <div role="alert">
        <h1 className="font-display text-2xl font-semibold">This page could not be shown</h1>
        <p className="mt-2 text-sm text-ink-700">Nothing you saved is lost. Try again, and if it keeps happening, tell your administrator.</p>
        <button type="button" onClick={reset} className="btn-primary mt-6">Try again</button>
      </div>
    </Card>
  );
}
