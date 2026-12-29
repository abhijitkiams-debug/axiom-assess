"use client";
/** Ticks every box named `name` in its form. */
export default function TickAll({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-brand-600" onChange={(e) => e.target.form?.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`).forEach((x) => { x.checked = e.target.checked; })} /> {children}
    </label>
  );
}
