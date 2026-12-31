# ARCHITECTURE.md

## 1. System Overview
Describe the complete system.

## 2. Technology Stack
- Frontend
- Backend
- Database
- Authentication
- Storage
- Messaging
- Infrastructure

## 3. Architecture Pattern
Define the chosen architecture and why.

## 4. Module Boundaries
Define responsibilities of every major module.

## 5. Data Flow
Document how information moves through the system.

## 6. Integrations
Document external services and dependencies.

## 7. Authentication & Authorization
Define identity, roles and permissions.

## 8. Error Handling
Define error propagation and recovery.

## 9. Scalability
Define expected workloads and bottlenecks.

The app's database connections run with `jit=off` (`src/lib/db.ts`): Postgres took half a second to compile queries that run in 5 ms.

## 10. Observability
- Structured logs
- Metrics
- Traces
- Error monitoring
- Audit trails

## 11. Deployment
Document environments and release strategy.

## 12. Architectural Constraints
Document what must not be changed without review.
