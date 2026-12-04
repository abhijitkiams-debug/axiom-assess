# PLAN: copy-voice (candidate screens first)

Words only, so no DESIGN.md: no modules, data or contracts change (SPEC §9, §10).

Approach: rewrite strings in place, one file at a time, following SPEC §6 and the glossary. Before editing a string, grep tests/ and src/ for it, so tests and any code that compares message text are updated with it. Then run tests, typecheck, lint and build, and check every candidate screen in a browser at 375px and desktop width.

Phase 1, candidate screens: login, /me (layout, home, rules and system check, test room, results, certificate, profile), password change, /verify, and the emails to candidates and colleges (src/lib/credentials.ts).
Phase 2, staff screens: a separate pass after phase 1 ships.
