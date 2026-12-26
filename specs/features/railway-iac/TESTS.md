# Tests
Run 2026-12-26 on 317bd0a plus this change, CLI 5.77.1, `railway` 3.26.0.

| AC | Check | Result |
|---|---|---|
| AC-001 | `tests/unit/railway-settings.test.ts`; type-checked against the SDK | Pass: five settings, no variables |
| AC-002 | `railway config plan --verbose` against live | Pass: 0 to add, 2 to change, 0 to destroy |
| AC-003 | lint, typecheck, build; 397 unit and regression, 129 integration, 16 isolation tests on a throwaway Postgres 18 | Pass |
| AC-004 | DEPLOYMENT.md 8.7 | Written; switch steps 1-4 done live; undo not rehearsed |
| AC-005 | Stored settings match after `apply` | Pass 2026-12-26: plan says up to date; deploy 526f0183 (317bd0a) took over with every `/login` check at 200 |
| AC-005 | First deploy without `railway.json` waits for `/login` | Not run: `railway.json` still there |

The two changes:
- `build.builder` null to `DOCKERFILE`: live already builds the Dockerfile,
  because `railway.json` says so.
- `deploy.healthcheckTimeout` null to 300: the documented default.

The health check path and the replica are not in the plan because the stored
values already match. The restart policy is not in it because on failure, 10 is
the default. A scratch copy with 7 retries did show up as a change, so Railway
reads the field.
