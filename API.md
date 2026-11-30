# API Documentation — RosterOps

All API endpoints live under `/api/*`, validate request bodies with `zod`, and return JSON.

## System & Dashboard
- `GET /api/health` — Database connectivity check and pod count.
- `GET /api/dashboard` — Aggregated executive KPIs, daily coverage series, pod breakdown, brand staffing split, upcoming holidays, approved leaves, and recent audit logs.
- `POST /api/seed` — Resets and re-seeds the 34-employee / 15-brand / 5-process / 4-pod demo dataset and regenerates the initial December 2026 roster.

## Organization & Workforce CRUD
- `GET /api/employees` — List all employees with pod info, assignments, weekly offs, unavailability, and leaves.
- `POST /api/employees` — Create employee (`employeeCode`, `name`, `email`, `role`, `podId`, `weeklyOffCount`, `maxConsecutiveDays`, `preferredWeeklyOffDays`, `shiftPreference`).
- `PATCH /api/employees/[id]` — Update employee profile & weekly-off preferences.
- `DELETE /api/employees/[id]` — Remove employee.
- `GET /api/brands` — List brands with process rules, assignments, and `SINGLE_RESOURCE` vs `MULTI_RESOURCE` classification.
- `POST /api/brands` — Create brand (and optional initial process rules).
- `PATCH /api/brands/[id]` — Update brand details or upsert a `BrandProcessRule` (`updateRule: { processId, operatingCalendarType, minStaffRequired, shiftWindow }`).
- `DELETE /api/brands/[id]` — Delete brand.
- `GET /api/processes` / `POST /api/processes` / `PATCH /api/processes/[id]` / `DELETE /api/processes/[id]` — Manage operational processes (`CS`, `ACC`, `RET`, `NDR`, `OPS`, etc.).
- `GET /api/pods` / `POST /api/pods` / `PATCH /api/pods/[id]` / `DELETE /api/pods/[id]` — Manage operational pods and assign/change Pod Leads.
- `GET /api/assignments` / `POST /api/assignments` / `DELETE /api/assignments?id=...` — Dynamically manage many-to-many `(employeeId, brandId, processId)` allocations with role (`PRIMARY`, `SHARED`, `BACKUP`).

## Availability, Leaves, Comp-Offs & Holidays
- `GET /api/availability` — Lists employee unavailability overrides and comp-offs.
- `POST /api/availability` — Mark an employee `UNAVAILABLE` / `PARTIAL` or clear back to `AVAILABLE` on a given `YYYY-MM-DD` date.
- `GET /api/leaves` / `POST /api/leaves` / `PATCH /api/leaves` — Submit planned leave requests and approve/reject (`PENDING | APPROVED | REJECTED`).
- `GET /api/comp-offs` / `POST /api/comp-offs` / `PATCH /api/comp-offs` — Track and approve compensatory time off.
- `GET /api/holidays` / `POST /api/holidays` / `DELETE /api/holidays?id=...` — Manage public holidays.

## Roster Generation, Validation, Change Management & Exports
- `GET /api/rosters` — List all generated roster versions ordered by year/month/version descending.
- `POST /api/rosters` — Generate and persist a monthly roster (`{ month, year, actor? }`). Runs the deterministic constraint engine and independent conflict detector.
- `GET /api/rosters/[id]` — Fetch full roster payload: `roster`, `dates`, `holidays`, `entries`, `conflicts`, `auditLogs`, `dailyCoverage`, `coverageMatrix`, and `meta`.
- `PATCH /api/rosters/[id]` — `{ action: "PUBLISH" | "ARCHIVE" }`. Returns `422` if attempting to publish a roster with `criticalConflicts > 0`.
- `POST /api/rosters/[id]/validate` — Re-run full conflict detection & coverage calculation on the current roster state.
- `POST /api/rosters/[id]/reassign` — Localized schedule change without wiping unrelated schedules:
  - `mode: "MANUAL_EDIT"`: `{ employeeId, date, status, assignedAllocations?, reason? }`
  - `mode: "ASSIGN_BACKUP"`: `{ backupEmployeeId, date, brandId, processId, shiftWindow?, reason? }`
  - Returns updated `roster`, `validation`, `diffs`, `beforeCoveragePercent`, `afterCoveragePercent`, `beforeCriticalConflicts`, `afterCriticalConflicts`.
- `POST /api/rosters/[id]/regenerate-affected` — `{ dates?: string[] }` regenerates only uncovered/affected dates while preserving unaffected schedules and manual overrides.
- `GET /api/rosters/[id]/export?format=csv|xlsx&type=roster|attendance|brand_coverage|process_staffing|conflicts` — Downloads formatted CSV or Excel (`.xlsx`) reports.
