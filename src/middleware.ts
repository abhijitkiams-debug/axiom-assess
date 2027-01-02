import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession, homeFor } from "@/lib/session";
import { CONSOLE_ROLES, MANDATE_ROLES, opens } from "@/lib/access";

const PUBLIC_API = ["/api/auth/login", "/api/auth/logout"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const method = req.method.toUpperCase();

  // CSRF defence-in-depth: mutating API calls must come from our own origin.
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) {
      return NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 });
    }
  }

  const user = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login" && user) return NextResponse.redirect(new URL(homeFor(user.role), req.url));

  // A company-made role gets as far as the page, which names its module (ADR-016).
  // /my is for anyone linked to an employee record, whatever their role: its pages check that (src/lib/people/guard.ts).
  const needs: readonly string[] | null = pathname.startsWith("/account") || /^\/my(\/|$)/.test(pathname) ? [...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"] : /^\/console\/mandates(\/|$)/.test(pathname) ? MANDATE_ROLES : ["/console/inbox", "/console/to-send"].includes(pathname) ? [...CONSOLE_ROLES, "RECRUITER"] : pathname.startsWith("/console") ? CONSOLE_ROLES : pathname.startsWith("/me") ? ["CANDIDATE"] : null;
  if (needs) {
    if (!user) {
      const url = new URL("/login", req.url);
      url.searchParams.set("next", pathname + req.nextUrl.search); // keep ?college= from a test link
      return NextResponse.redirect(url);
    }
    if (!opens(needs, user.role) && !(user.role === "STAFF" && pathname.startsWith("/console"))) return NextResponse.redirect(new URL(homeFor(user.role), req.url));
  }

  if (pathname.startsWith("/api/") && !PUBLIC_API.includes(pathname) && !user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  return NextResponse.next();
}

// Not /api/apply/…: anyone may send there, and passing through here would read the whole upload before its size is checked.
export const config = { matcher: ["/console/:path*", "/me/:path*", "/my/:path*", "/account/:path*", "/api/((?!apply/).*)", "/login"] };
