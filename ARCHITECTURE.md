# System Architecture — RosterOps

## 1. High-Level Layered Architecture

```mermaid
flowchart TD
    UI["Next.js 16 App Router UI (9 Pages + Recharts + Radix/Tailwind)"]
    API["Next.js Route Handlers (/api/* with Zod Validation)"]
    SVC["Roster Service Layer (src/lib/services/rosterService.ts)"]
    ENG["Deterministic Scheduling Engine (src/lib/scheduling/)"]
    DB["PostgreSQL / PGlite via Drizzle ORM (src/db/)"]

    UI --> API
    API --> SVC
    SVC --> ENG
    SVC --> DB
    API --> DB
```

### Layer Responsibilities
1. **Presentation Layer (`src/app/*`, `src/components/*`)**:
   - 9 dedicated enterprise pages: Executive Dashboard, Roster Planner (5 views), Conflict Center, Employees, Brands & Rules, Processes, Operational Pods, Leaves & Holidays, Reports & Exports.
   - Client components communicate exclusively through typed REST JSON endpoints with optimistic feedback and Sonner toast alerts.
2. **API & Validation Layer (`src/app/api/*`)**:
   - Zod-validated route handlers for CRUD operations, roster generation, live revalidation, localized reassignment, localized regeneration, publishing gate, and CSV/Excel streaming exports.
3. **Domain & Service Layer (`src/lib/services/`, `src/lib/scheduling/`)**:
   - `calendar.ts`: Operating calendar evaluator (`365_DAYS`, `EXCEPT_PUBLIC_HOLIDAYS`, `SUNDAYS_AND_HOLIDAYS_OFF`, `CUSTOM`), date-specific/day-of-week coverage overrides, and shift-window compatibility checks.
   - `engine.ts`: 6-phase deterministic constraint solver.
   - `conflicts.ts`: Independent validator scanning all 9 conflict categories (`BRAND_NO_COVERAGE`, `PROCESS_UNDERSTAFFED`, `UNAVAILABLE_ASSIGNED`, `LEAVE_CONFLICT`, `OVERLAPPING_RESPONSIBILITIES`, `INSUFFICIENT_ALLOCATION`, `WEEKLY_OFF_VIOLATION`, `MULTI_BRAND_GAP`, `PREFERENCE_VIOLATION`).
   - `recommendations.ts`: Ranked backup finder scoring active teammates by exact brand/process assignment, process qualification, pod proximity, role, and workload headroom.
   - `localizedUpdate.ts`: Cell-level manual edits, backup assignments, localized date regeneration, and before/after diff calculation.
4. **Persistence Layer (`src/db/`)**:
   - 17 normalized PostgreSQL tables defined in `src/db/schema.ts`, auto-bootstrapped via `src/db/migrate.ts`, and seeded with 34 employees, 15 brands, 5 processes, and 4 pods via `src/db/seed.ts`.

---

## 2. Entity-Relationship Model

```mermaid
erDiagram
    OPERATIONAL_PODS ||--o{ EMPLOYEES : "contains"
    OPERATIONAL_PODS ||--o{ POD_LEADS : "led_by"
    EMPLOYEES ||--o{ POD_LEADS : "leads"
    EMPLOYEES ||--o{ EMPLOYEE_ASSIGNMENTS : "assigned_to"
    BRANDS ||--o{ EMPLOYEE_ASSIGNMENTS : "staffed_by"
    PROCESSES ||--o{ EMPLOYEE_ASSIGNMENTS : "executed_in"
    BRANDS ||--o{ BRAND_PROCESS_RULES : "configures"
    PROCESSES ||--o{ BRAND_PROCESS_RULES : "governed_by"
    BRAND_PROCESS_RULES ||--o{ COVERAGE_REQUIREMENTS : "overrides"
    EMPLOYEES ||--o{ EMPLOYEE_AVAILABILITY : "overrides"
    EMPLOYEES ||--o{ WEEKLY_OFFS : "prefers"
    EMPLOYEES ||--o{ PLANNED_LEAVES : "requests"
    EMPLOYEES ||--o{ COMP_OFFS : "earns"
    ROSTERS ||--o{ ROSTER_ENTRIES : "contains"
    ROSTERS ||--o{ SCHEDULING_CONFLICTS : "flags"
    ROSTERS ||--o{ ROSTER_AUDIT_LOGS : "audits"
    EMPLOYEES ||--o{ ROSTER_ENTRIES : "scheduled_in"
```

---

## 3. Scheduling & Conflict Pipeline

```mermaid
flowchart LR
    A["Load SchedulingInput (Employees, Rules, Leaves, Holidays, CompOffs, Availability)"] --> B["Phase 1: Lock Unavailability, Approved Leaves, CompOffs, Closed Holidays"]
    B --> C["Phase 2: Compute Daily Brand-Process Demand Slots"]
    C --> D["Phase 3: Staggered Weekly Offs & Consecutive-Day Sliding Guard"]
    D --> E["Phase 4: MRV Demand Ordering + Soft-Scored Candidate Selection"]
    E --> F["Phase 5: Standby Annotation"]
    F --> G["Phase 6: Independent ConflictDetector + Backup Recommender"]
    G -->|0 Critical Conflicts| H["Status: VALIDATED (Publishable)"]
    G -->|>0 Critical Conflicts| I["Status: CONFLICTS_FOUND (Publish Blocked + Backups Attached)"]
```

---

## 4. Scalability & Production Readiness
- **Stateless Web Tier**: All state resides in PostgreSQL; Next.js routes run dynamically (`force-dynamic` where required) with zero in-memory session coupling.
- **Batched DB Persistence**: Roster entries (1,000+ rows/month) and conflict records are inserted in parameterized batches to respect PostgreSQL bind-parameter limits and minimize round-trips.
- **Indexing Strategy**: Composite unique indexes on `(roster_id, employee_id, date)`, `(employee_id, brand_id, process_id)`, `(brand_id, process_id)`, and `(employee_id, date)` guarantee O(log N) lookups for both UI queries and localized revalidation.
