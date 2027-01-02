"use client";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { loadsAfresh } from "@/lib/lit";
import { asksToChange, linkOpens } from "@/lib/modules";
import { useReadOnly, useStaff } from "./ReadOnly";

/** A link that a company-made role gets only where it may go: a name stays as text, a button or a way to change something goes. For everyone else it is a link. */
export default function Link({ href, ...rest }: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
  const staff = useStaff(), looks = useReadOnly(), path = usePathname();
  if (staff && !linkOpens(href, path, staff, looks)) {
    const { className = "", children } = rest;
    return asksToChange(href) || /\bbtn/.test(className) || href.startsWith("/api/export/") ? null : <span className={className.replace(/\b(hover:underline|text-brand-\d+)\b/g, "")}>{children}</span>;
  }
  if (!href.startsWith("/api/") && !loadsAfresh(path, href)) return <NextLink href={href} {...rest} />;
  const { className, children } = rest;
  return <a href={href} className={className}>{children}</a>;
}
