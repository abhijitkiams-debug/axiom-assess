"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { loadsAfresh } from "@/lib/lit";

/** Every link of the frame. To and from the attendance page the browser loads afresh. */
export default function Go({ href, ...rest }: Omit<ComponentProps<"a">, "href" | "ref"> & { href: string }) {
  return loadsAfresh(usePathname(), href) ? <a href={href} {...rest} /> : <Link href={href} {...rest} />;
}
