# berUang

Read this first. Load only task-relevant sections. Expand for dependencies or unresolved questions.

## Task index

- [PRD](docs/PRD.md) — scope, privacy, finance, decisions, acceptance and release gates.
- [Architecture](docs/ARCHITECTURE.md) — layers, data, RPC, security, delivery. Pair with PRD for finance/access changes.
- [Design](docs/DESIGN.md) — screens, states, accessibility and authoritative logo reference. Use the wordmark until the original arrives.
- [Brand](docs/BRAND.md) — branding only. Draft assets await approval.
- [Audit](docs/AUDIT.md) — gaps and risks. Verify proposals against specs.
- [Prompts](docs/PROMPTS.md) — templates and checkpoints as needed.

## Rules

- Inspect selectively with `rg`, `git diff` and a current code graph if available. Avoid broad scans, generated files, lockfiles and full logs unless necessary.
- One vertical slice. Reuse primitives. No unrelated refactors. Justify new dependencies and obtain required approvals. Paid services and deployment require approval.
- Feature-based Clean Architecture. Independent domain, application use cases, infrastructure adapters, presentation UI. Compose at app boundary. Thin routes, public feature APIs only. No cycles, deep cross-feature imports, empty layers or generic abstractions.
- Flag financial ambiguity. Never invent rules. Use integer IDR, RLS and atomic, idempotent backend RPCs for financial writes. The ledger is authoritative. Never duplicate authoritative rules in UI. No real financial data in logs/tests.
- Accessible mobile-first monochrome Flat 2.0 for berUang. Bear mascot only where meaningful.
- Run targeted tests and applicable lint/typechecks. Broaden for shared/finance/security changes. Test atomicity, idempotency, RLS, privacy and concurrency where affected. Never weaken security or skip checks to save tokens.
- Report changes, files, results, blockers, risks and unverified behavior briefly. Code/diff/log dumps only on request. Keep multi-session checkpoints short. Update only changed decisions.
