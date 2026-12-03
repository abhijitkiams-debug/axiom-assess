---
name: architecture-design
description: Design or change the architecture of this system or a feature - module boundaries, data model, API contracts, integrations, security and scalability - and record decisions as ADRs. Use for DESIGN.md of a feature or any structural change.
---

# Architecture design

1. Read AGENTS.md, docs/ARCHITECTURE.md, memory/ARCHITECTURE_MEMORY.md and
   the feature's SPEC.md (must be approved).
2. Identify affected modules and boundaries; reuse before adding.
3. Define data changes (docs/DATA_MODEL.md; migrations only, never silent).
4. Define API contracts: endpoints, payloads, responses, errors
   (docs/API_CONTRACTS.md).
5. Security: authentication, authorization, input validation, data exposure.
6. Backward compatibility: what breaks for existing clients or data.
7. Scalability and failure modes: expected load, bottlenecks, recovery.
8. Present options with trade-offs when there is a real choice; recommend one.
9. Write the feature's DESIGN.md. Record significant decisions as
   docs/decisions/ADR-NNN-<title>.md (template: ADR-000-template.md).
10. Wait for approval before major architectural or security-sensitive changes.
