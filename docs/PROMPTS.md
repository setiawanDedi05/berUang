# berUang — Token-efficient prompts
Use from repository root. AGENTS.md routes context; no need to paste the PRD each time. These are templates, not executable skills.

## Implement
Implement [feature] per AGENTS.md and relevant spec sections. Inspect only affected code. Reuse existing patterns; minimal safe diff. Run relevant checks. Report changes, tests, risks.

## Bug fix
Fix [symptom/repro]. Trace affected path, confirm root cause, add regression test, minimal fix. Report evidence and verification.

## Review
Review current diff for correctness, privacy/RLS, financial invariants, concurrency, security, performance and accessibility as relevant. Findings only: severity, file:line, impact, fix. State unverified areas.

## UI
Implement [screen] per relevant DESIGN.md section. Reuse components/tokens. Verify mobile, desktop, light/dark and accessibility. No unrelated changes.

## Resume
Read latest checkpoint and git status/diff. Continue [task] from unfinished step; do not redo verified work. Validate changed assumptions.

## Checkpoint
Summarize current task, decisions, changed files, checks/results, blockers, next step in <= 200 words. Do not include secrets.

## Verification policy
Use focused tests during iteration, broader regression checks at integration/release or when shared finance/security code changes. Short prompts alone do not guarantee lower usage: retrieved context, tool output and reasoning also count. Do not truncate failure evidence needed for diagnosis.

## Start project
Read AGENTS.md. Implement phase 1 from docs/ARCHITECTURE.md only. Scaffold feature-based Clean Architecture, static PWA, auth/workspace/RLS and tests. Use relevant PRD/design sections. No paid services or deployment. Report changes, checks, blockers; checkpoint next phase.
