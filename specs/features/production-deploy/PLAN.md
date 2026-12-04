# PLAN — Production deploy

Spec: [SPEC.md](SPEC.md) (Approved). Design: [DESIGN.md](DESIGN.md).
Executed inline (small change). No commits unless the user asks.

1. `src/lib/seed-mode.ts` + `tests/unit/seed-mode.test.ts` (TDD): demo when `SEED_DEMO` ≠ "0"; skip when users exist (even with invalid admin vars); admin with valid vars; no-admin when either var missing; throws on short password or bad email, without echoing the password.
2. Wire `prisma/seed.ts` to the plan.
3. `docker-compose.prod.yml`, `Caddyfile`, `.env.production.example`, `.gitignore`.
4. Verify: `npm test`, typecheck, lint, build; `docker compose ... config` for AC-007/008; seed run on a throwaway project for AC-001/002/004 when Docker is available.
5. Docs: DEPLOYMENT.md, SECURITY_REVIEW, CHANGELOG, TESTS.md, REVIEW.md, memory.
