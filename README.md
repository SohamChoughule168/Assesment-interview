# RosterOps — Smart Roster Management System

A production-quality, constraint-driven workforce roster management system built for D2C customer experience (CX) operations teams managing 30+ employees across multiple D2C brands, operational processes, operational pods, and heterogeneous operating calendars.

> **Assessment**: DataStraw Tech Internship Assessment — Smart Roster Management System

---

## Key Features

- **Deterministic Constraint-Based Scheduling Engine** (`src/lib/scheduling/`):
  - **Hard Constraints**: Employee unavailability, approved leaves, approved comp-offs, public holiday exclusions, incompatible shift windows (`MORNING` vs `EVENING`), maximum consecutive working days (`<= 6`), mandatory weekly-off quotas, qualified/assigned resource verification, and minimum daily SLA coverage.
  - **Soft Constraints & Scoring**: Weekly-off day preferences, staggered off-day fairness, balanced monthly workload distribution, consecutive-streak minimization, and `PRIMARY > SHARED > BACKUP` continuity.
  - **Honest Failure Reporting**: Never silently marks an invalid roster as valid—unresolvable gaps remain explicit with `CONFLICTS_FOUND` status and block publishing.
- **Independent Conflict Detection & Backup Recommendation Engine**:
  - Detects 9 conflict categories (`BRAND_NO_COVERAGE`, `PROCESS_UNDERSTAFFED`, `UNAVAILABLE_ASSIGNED`, `LEAVE_CONFLICT`, `OVERLAPPING_RESPONSIBILITIES`, `INSUFFICIENT_ALLOCATION`, `WEEKLY_OFF_VIOLATION`, `MULTI_BRAND_GAP`, `PREFERENCE_VIOLATION`).
  - Ranks qualified backup candidates by brand/process familiarity, pod proximity, role, and workload headroom.
- **Localized Change Management & Audit Trail**:
  - Edit individual schedule cells, simulate unavailability, assign recommended backups, or regenerate only affected dates—preserving unaffected employees and manual overrides.
  - Displays before-and-after coverage/conflict diffs and persists immutable audit logs.
- **9 Enterprise Application Pages**:
  1. **Executive Dashboard** (`/`) — Live KPIs, daily SLA coverage chart, pod distribution, upcoming holidays, approved leaves, and audit trail.
  2. **Roster Planner** (`/roster`) — Month/year generation, 5 stakeholder views (Company-Wide, Brand-Wise, Process-Wise, Pod-Wise, Employee-Wise), live cell editing, unavailability simulation, backup reassignment, and publishing gate.
  3. **Conflict Center** (`/conflicts`) — Filterable critical violations, coverage gaps, warnings, and one-click backup reassignment.
  4. **Employee Management** (`/employees`) — Directory, search/filters, CRUD, dynamic brand/process assignments, weekly-off preferences, and availability overrides.
  5. **Brand Management** (`/brands`) — Single-resource vs. multi-resource directory and per-process operating calendar & staffing rules.
  6. **Process Management** (`/processes`) — Process definitions (`CS`, `ACC`, `RET`, `NDR`, `OPS`) and brand SLA schedules.
  7. **Pod Management** (`/pods`) — Operational pods, Pod Leads assignment, and pod rosters.
  8. **Leave & Holiday Management** (`/leaves-holidays`) — Public holiday calendar, leave requests & approvals, comp-off tracking, and unavailability overrides.
  9. **Reports & Exports** (`/reports`) — Attendance, brand coverage, process staffing, and conflict reports with **CSV** and **Excel (`.xlsx`)** downloads.

---

## Technology Stack

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI primitives, Recharts, Lucide Icons, Sonner
- **Backend & Validation**: Next.js Route Handlers, Zod, `xlsx`
- **Database & ORM**: Drizzle ORM (`drizzle-orm/pg-core`) with dual PostgreSQL support:
  - **Production**: PostgreSQL (`pg` / `node-postgres`) via `DATABASE_URL`
  - **Zero-Config Local / Testing**: Embedded PostgreSQL via `@electric-sql/pglite`
- **Testing**: Vitest (unit + in-memory PostgreSQL integration tests)

---

## Architecture & Database Schema

See [ARCHITECTURE.md](./ARCHITECTURE.md), [APPROACH.md](./APPROACH.md), and [API.md](./API.md) for detailed diagrams and endpoint specifications.

The relational PostgreSQL schema (`src/db/schema.ts`) models 17 normalized tables:
`operational_pods`, `employees`, `pod_leads`, `brands`, `processes`, `brand_process_rules`, `coverage_requirements`, `employee_assignments`, `employee_availability`, `weekly_offs`, `public_holidays`, `planned_leaves`, `comp_offs`, `rosters`, `roster_entries`, `scheduling_conflicts`, and `roster_audit_logs`.

### Realistic Demonstration Dataset (`src/db/seed.ts`)
- **34 Active Employees** distributed across **4 Operational Pods** (`Pod Alpha`, `Pod Beta`, `Pod Gamma`, `Pod Delta`), each with a designated **Pod Lead**.
- **15 D2C Brands**:
  - **12 Single-Resource Brands (80%)**: One dedicated owner manages all processes for that brand (e.g., `Kaya Botanicals`, `UrbanThread Co`, `Veda Naturals`, `PureSip Hydration`).
  - **3 Multi-Resource Brands (20%)**: `Verve Athletic` (3 employees handling separate processes on different calendars: `CS` 365 days, `ACC` except holidays, `NDR` Sundays & holidays off), `Aura Organics` (overlapping/shared `CS` requiring min 2 staff daily + separate `RET`/`OPS`), and `Lumina Living` (2 specialists splitting processes).
- **5 Processes**: `CS`, `ACC`, `RET`, `NDR`, `OPS`.

---

## Local Setup & Development

### 1. Prerequisites
- Node.js 20+ (tested on Node v26.13.0)
- npm 10+
- Optional: External PostgreSQL database (if omitted, embedded PGlite persists automatically to `./.pglite`)

### 2. Installation
```bash
npm install
cp .env.example .env
```

### 3. Environment Variables (`.env.example`)
```env
DATABASE_URL=
PGLITE_DATA_DIR=./.pglite
NODE_ENV=development
NEXT_PUBLIC_APP_NAME="RosterOps — Smart Roster Management"
```

### 4. Seed & Run Development Server
```bash
npm run db:seed
npm run dev
```
Open `http://localhost:3000`. (Note: Even without running `db:seed` manually, the API layer auto-bootstraps schema and seeds on first request if empty.)

### 5. Verification Commands
```bash
npm run typecheck
npm run lint
npm run test:run
npm run build
```

---

## Deployment Instructions (Vercel + Neon/Supabase PostgreSQL)

1. Provision a PostgreSQL database on **Neon**, **Supabase**, or **Render** and copy its connection string.
2. Deploy this repository to **Vercel** (or any Node.js container host running `npm run build && npm run start`).
3. Set `DATABASE_URL` in the hosting environment variables.
4. On first request (or via `npx drizzle-kit push && npm run db:seed`), the schema and realistic 34-employee / 15-brand dataset are initialized cleanly in PostgreSQL.

---

## Answers to the 8 Assessment Questions

### 1. How did you model employees, brands, processes, pods, and their relationships?
I modeled the domain using 17 normalized PostgreSQL tables in `src/db/schema.ts`:
- `operational_pods` groups `employees` via `pod_id` and links to `pod_leads` (`pod_id`, `employee_id`).
- `brands` and `processes` are decoupled from `employees`. Each active `(brand, process)` pair has a `brand_process_rules` row defining its own `operatingCalendarType`, `minStaffRequired`, `shiftWindow`, and optional `coverage_requirements` day/date overrides.
- `employee_assignments` models the many-to-many relationship across `(employee_id, brand_id, process_id)` with `assignment_role` (`PRIMARY`, `SHARED`, `BACKUP`) and `is_primary_brand_owner`. This allows one employee to own multiple processes for a single-resource brand, multiple employees to handle separate or shared processes on a multi-resource brand, and floaters/pod leads to hold cross-brand backup qualifications.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
`generateMonthlyRoster()` (`src/lib/scheduling/engine.ts`) runs a deterministic 6-phase solver:
1. Locks hard blocks (`UNAVAILABLE`, `APPROVED` leaves, `APPROVED` comp-offs, closed public holidays).
2. Evaluates daily operating demands per active `brand_process_rules` entry.
3. Allocates weekly offs per week (staggered between primary and backup staff) plus a sliding-window consecutive-day guard (`<= maxConsecutiveDays`).
4. Orders daily demands using **Minimum Remaining Values (MRV)**—scheduling the most constrained slots first—and picks eligible candidates using a deterministic soft-constraint score (`PRIMARY > SHARED > BACKUP`, brand continuity, shift preference, workload balance).
5. Annotates unallocated available staff as standby capacity.
6. Passes the complete roster through an independent validator (`validateRoster()` in `src/lib/scheduling/conflicts.ts`) which checks every hard and soft constraint from scratch. A roster is marked `VALIDATED` (and eligible for `PUBLISHED`) **only** when `criticalConflicts === 0`.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?
- **Single-resource brands**: Marked via `isPrimaryBrandOwner = true` across all processes of that brand. In `areAllocationsCompatible()` (`src/lib/scheduling/calendar.ts`), one employee covering multiple compatible processes (`CS`, `ACC`, `NDR`) under the **same brand** within the same shift window is treated as a single cohesive shift—not an overlapping shift violation. When the brand follows `SUNDAYS_AND_HOLIDAYS_OFF`, the owner automatically receives Sundays and holidays off with 100% coverage; when it operates `365_DAYS` or `EXCEPT_PUBLIC_HOLIDAYS`, the solver staggers the owner's weekly off against a `BACKUP` floater.
- **Multi-resource brands**: Modeled via separate `(employee, brand, process)` assignments (e.g., `Verve Athletic` where 3 employees own `CS`, `ACC`, `NDR` on separate operating calendars) or `SHARED` assignments with `minStaffRequired >= 2` (e.g., `Aura Organics` CS), where the MRV solver guarantees at least `minStaffRequired` distinct active employees are scheduled every operating day.

### 4. What happens when an employee managing all processes for a brand becomes unavailable on a required working day?
1. Marking that employee `UNAVAILABLE` (via Roster Planner cell click, "Simulate Unavailability", or Leaves/Availability) triggers `applyManualScheduleChange()`, updating only that employee's date entry without disturbing unaffected schedules.
2. `validateRoster()` immediately detects the resulting `BRAND_NO_COVERAGE` / `PROCESS_UNDERSTAFFED` critical conflicts for every affected process on that date (and `MULTI_BRAND_GAP` if they spanned multiple brands).
3. `recommendBackupResources()` scores all active teammates not blocked on that day (prioritizing same-process qualification, same pod, pod leads/floaters, and workload headroom) and attaches ranked `recommendedBackups` to each conflict.
4. The Operations Manager sees the exact before/after coverage impact and can click **Assign Backup** to resolve the gaps, revalidate, and restore 100% coverage.

### 5. How does your system handle conflicting requirements or insufficient staffing?
It strictly separates **hard constraints** (unavailability, approved leave/comp-off, shift window incompatibility, `maxConsecutiveDays`, weekly-off quota, minimum coverage) from **soft constraints** (preferred weekly-off day, workload balance). Required client coverage overrides soft weekly-off preferences (emitting a `WARNING: PREFERENCE_VIOLATION`), whereas hard constraints are **never** silently violated. If minimum staffing cannot be satisfied without breaking hard constraints, the solver leaves the slot uncovered, sets roster status to `CONFLICTS_FOUND`, emits detailed `CRITICAL` conflict records with suggested resolutions, and enforces a server-side `422` block against publishing (`publishRosterInDb()`).

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?
- **Automated**: Calendar demand expansion, leave/holiday/comp-off blocking, staggered weekly-off placement, MRV-based shift allocation, full-month conflict validation, backup candidate ranking, and coverage/attendance reporting. These are deterministic, high-volume constraint checks where human spreadsheet planning is error-prone.
- **Human-Controlled**: Leave & comp-off approvals, brand/process SLA rule configuration, deciding which backup employee to assign during an unplanned gap, manual shift overrides, and final roster publication. Operations managers hold context (client sensitivity, training ramp-up, interpersonal fairness) that shouldn't be silently overridden by an algorithm.

### 7. If the company doubled its team and brand count, what would you change about your solution?
1. **Solver Architecture**: Upgrade Phase 4 + local swap optimization to an integer linear programming / CP-SAT microservice (e.g., OR-Tools in Python FastAPI) for global optimality across 70+ employees and 30+ brands while keeping the same REST contract and TypeScript validation gate.
2. **Database & Read Performance**: Add server-side pagination/virtualization on the Company-Wide Roster Grid, materialized daily coverage summaries, and PostgreSQL table partitioning on `roster_entries` by `(year, month)`.
3. **Background Job Queue**: Offload full-month roster generation and bulk exports to an async worker queue with progress updates so HTTP requests never risk serverless timeouts.

### 8. If you had one additional week to work on this, what would you improve first?
1. **Multi-Month Rolling Boundary State**: Load the final 6 days of month `M - 1` into month `M`'s solver so consecutive-day limits and comp-off balances carry seamlessly across month boundaries.
2. **Pod Lead Approval Workflow & Role-Based Auth**: Add NextAuth/Clerk RBAC with Pod Lead sign-off queues and Slack/email notifications when a published roster is modified.
3. **Interactive Scenario Comparison ("What-If Sandbox")**: Allow managers to clone a published roster into a draft sandbox, test staffing/calendar changes side-by-side, and merge only approved diffs.
