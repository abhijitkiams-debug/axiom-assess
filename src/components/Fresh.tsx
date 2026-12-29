"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Shown on a page that was new to the person until now: the menu above it, drawn before, counts again. */
export default function Fresh() {
  const router = useRouter();
  useEffect(() => router.refresh(), [router]);
  return null;
}
