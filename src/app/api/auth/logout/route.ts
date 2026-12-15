import { NextResponse } from "next/server";
import { endSession } from "@/lib/auth";

export async function POST() {
  endSession();
  // Relative: behind a proxy the request URL is the container's own address, not the public site.
  return new NextResponse(null, { status: 303, headers: { Location: "/login" } });
}

// A page that finds a cookie for an inactive or deleted user redirects here to clear it (specs/bugs/stale-session-loop).
export const GET = POST;
