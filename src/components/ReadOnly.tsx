"use client";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { looksOnly, type Staff } from "@/lib/modules";

/** Whether this part of the page is only for looking. What changes something then draws nothing. The server refuses it whatever the page shows. */
const Looking = createContext(false);
export const useReadOnly = () => useContext(Looking);

type Given = Pick<Staff, "levels" | "ticks">;
const Who = createContext<Given | null>(null);
/** A company-made role's own levels and ticks, or null for everyone else. */
export const useStaff = () => useContext(Who);

/** Around every console page. */
export function ReadOnlyPages({ staff, children }: { staff: Given | null; children: ReactNode }) {
  const only = looksOnly(usePathname(), staff?.levels ?? {}) && !!staff;
  // data-looking: a card left with only its title goes too (globals.css).
  return <Who.Provider value={staff}><Looking.Provider value={only}>{staff ? <div data-looking={only || undefined}>{children}</div> : children}</Looking.Provider></Who.Provider>;
}

/** A part of a page that belongs to another module than the page. */
export const Part = ({ edits, children }: { edits: boolean; children: ReactNode }) => <Looking.Provider value={!edits}>{children}</Looking.Provider>;

/** What stands in a form's place for whoever only looks. */
export const Looked = ({ children }: { children: ReactNode }) => (useReadOnly() ? children : null);
