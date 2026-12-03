# Backend rules

- Validate and sanitize all inputs at the API boundary.
- Enforce authentication and authorization on every endpoint, server-side.
- Keep request handlers thin; business logic lives in services/modules.
- Explicit error handling with consistent error responses
  (docs/API_CONTRACTS.md).
- No N+1 queries; index what you filter on.
- Schema changes only through migrations, never silently
  (docs/DATA_MODEL.md + an ADR when significant).
- Idempotency for retries and duplicate requests where it matters.
- Structured logs; never log secrets or personal data.
