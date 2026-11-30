# Engineering Approach — Smart Roster Management System

## 1. Problem Analysis & Core Insight
Customer experience (CX) operations for D2C brands cannot be solved by generic shift-calendar tools because the workforce structure is **asymmetric** and **constraint-coupled**:
- **80% Single-Resource Brands**: One dedicated employee owns every operational process (`CS`, `ACC`, `RET`, `NDR`) for a brand. A single weekly off, sick day, or leave on an operating day immediately drops the entire brand to 0% coverage unless a qualified backup is available.
- **20% Multi-Resource Brands**: Some enterprise brands split processes across different employees (e.g., separate `CS`, `ACC`, `NDR` specialists), while others share high-volume processes (`minStaffRequired >= 2`) across 3+ rotating specialists.
- **Heterogeneous Operating Calendars**: Even within the same brand, `Customer Support` may run `365_DAYS` (including Sundays and public holidays), `Abandoned Cart Conversions` may run `EXCEPT_PUBLIC_HOLIDAYS`, and `NDR` may run `SUNDAYS_AND_HOLIDAYS_OFF`.

Therefore, the core engineering objective is **decoupling brand/process demand calendars from individual employee work schedules**, solving a deterministic constraint satisfaction problem, and never silently masking an unfeasible schedule as valid.

---

## 2. Key Architectural Decisions

### A. Pure Domain Engine Decoupled from UI & DB
All scheduling logic lives in `src/lib/scheduling/` as pure TypeScript modules (`calendar.ts`, `engine.ts`, `conflicts.ts`, `recommendations.ts`, `localizedUpdate.ts`). Neither the solver nor the conflict detector depends on React, Next.js HTTP handlers, or SQL drivers. This guarantees:
- Fast deterministic unit testing (`vitest`) with zero UI/network overhead.
- Identical validation rules whether a roster is freshly generated, manually edited in the grid, or modified via leave approval.

### B. Dual-Mode PostgreSQL Persistence
The relational schema (`src/db/schema.ts`) uses PostgreSQL via Drizzle ORM with full foreign keys, unique constraints, and indexes across 17 tables (`operational_pods`, `employees`, `pod_leads`, `brands`, `processes`, `brand_process_rules`, `coverage_requirements`, `employee_assignments`, `employee_availability`, `weekly_offs`, `public_holidays`, `planned_leaves`, `comp_offs`, `rosters`, `roster_entries`, `scheduling_conflicts`, `roster_audit_logs`).
- **Production**: Connects to any PostgreSQL database (`DATABASE_URL` — Neon, Supabase, Render, RDS) via `node-postgres`.
- **Zero-Config Local / Testing**: Automatically uses `@electric-sql/pglite` (embedded PostgreSQL engine) persisted in `./.pglite` (or in-memory for isolated integration tests).

### C. Deterministic Multi-Phase Constraint Solver
Rather than using an LLM or randomized heuristic that can hallucinate invalid schedules, `generateMonthlyRoster()` executes a 6-phase deterministic pipeline:
1. **Hard-Block Initialization**: Locks `UNAVAILABLE` overrides, `APPROVED` `PlannedLeaves`, `APPROVED` `CompOffs`, and closed `PublicHolidays` so blocked employees are never scheduled to work.
2. **Daily Demand Extraction**: Evaluates each active `(Brand, Process)` rule against its independent `operatingCalendarType` and day/date `CoverageRequirements`.
3. **Staggered Weekly-Off Allocation & Consecutive-Day Guard**: Assigns required weekly offs (`weeklyOffCount` per week, `maxConsecutiveDays <= 6`). Dedicated primary owners on `SUNDAYS_AND_HOLIDAYS_OFF` brands receive offs on closed brand days; staff on `365_DAYS` / `EXCEPT_PUBLIC_HOLIDAYS` brands have offs staggered against their `BACKUP`/`SHARED` peers so coverage stays intact.
4. **MRV Demand Assignment + Soft Scoring**: Sorts daily demands by **Minimum Remaining Values** (fewest eligible candidates first—protecting single-resource and specialized shifts first) and ranks candidates using deterministic soft scoring (`PRIMARY > SHARED > BACKUP`, same-brand continuity, shift preference match, monthly workload fairness, and consecutive-streak minimization).
5. **Standby Annotation**: Marks unblocked non-off employees without active brand slots as standby cross-brand capacity.
6. **Independent Validation**: Runs `validateRoster()` over the output to verify every hard and soft constraint, compute coverage %, and attach ranked `BackupRecommendationItem[]` to any gap.

### D. Localized Change Management & Auditability
When an operations manager marks a single-resource owner unavailable or approves a last-minute leave, regenerating the entire month would needlessly disrupt 30+ teammates. Instead:
- `applyManualScheduleChange()` and `assignBackupToGap()` mutate only the targeted cell(s), mark `isManualOverride = true`, run `validateRoster()`, compute an exact before-and-after diff (`beforeCoveragePercent -> afterCoveragePercent`, `beforeCriticalConflicts -> afterCriticalConflicts`), and persist an entry to `roster_audit_logs`.
- `publishRosterInDb()` enforces a hard backend gate: **any roster with `criticalConflicts > 0` throws a `422` error and cannot be published.**
