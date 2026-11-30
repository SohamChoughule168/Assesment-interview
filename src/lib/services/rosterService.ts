import { eq, desc } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import {
  brands,
  brandProcessRules,
  compOffs,
  coverageRequirements,
  employeeAssignments,
  employeeAvailability,
  employees,
  operationalPods,
  plannedLeaves,
  processes,
  publicHolidays,
  rosterAuditLogs,
  rosterEntries,
  rosters,
  schedulingConflicts,
  weeklyOffs,
  type AllocationSlot,
  type RosterEntryStatus,
  type ShiftWindow,
} from "@/db/schema";
import { generateMonthlyRoster } from "@/lib/scheduling/engine";
import { validateRoster } from "@/lib/scheduling/conflicts";
import {
  applyManualScheduleChange,
  assignBackupToGap,
  regenerateAffectedDates,
} from "@/lib/scheduling/localizedUpdate";
import type {
  GeneratedRosterEntry,
  SchedulingInput,
} from "@/lib/scheduling/types";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export async function loadSchedulingInput(
  db: AppDatabase,
  year: number,
  month: number
): Promise<SchedulingInput> {
  const [
    podRows,
    empRows,
    brandRows,
    procRows,
    ruleRows,
    covReqRows,
    assignRows,
    availRows,
    weeklyOffRows,
    holidayRows,
    leaveRows,
    compOffRows,
  ] = await Promise.all([
    db.select().from(operationalPods),
    db.select().from(employees),
    db.select().from(brands),
    db.select().from(processes),
    db.select().from(brandProcessRules),
    db.select().from(coverageRequirements),
    db.select().from(employeeAssignments),
    db.select().from(employeeAvailability),
    db.select().from(weeklyOffs),
    db.select().from(publicHolidays),
    db.select().from(plannedLeaves),
    db.select().from(compOffs),
  ]);

  return {
    month,
    year,
    pods: podRows,
    employees: empRows,
    brands: brandRows,
    processes: procRows,
    brandProcessRules: ruleRows,
    coverageRequirements: covReqRows,
    assignments: assignRows,
    availability: availRows.map((a) => ({
      employeeId: a.employeeId,
      date: a.date,
      status: a.status as "AVAILABLE" | "UNAVAILABLE" | "PARTIAL",
      reason: a.reason,
    })),
    weeklyOffs: weeklyOffRows,
    holidays: holidayRows,
    leaves: leaveRows,
    compOffs: compOffRows,
  };
}

export async function generateAndSaveRoster(
  db: AppDatabase,
  year: number,
  month: number,
  actor = "Operations Manager"
) {
  const input = await loadSchedulingInput(db, year, month);
  const result = generateMonthlyRoster(input);

  const existing = await db
    .select()
    .from(rosters)
    .where(eq(rosters.year, year));
  const sameMonth = existing.filter((r) => r.month === month);
  const nextVersion =
    sameMonth.length > 0
      ? Math.max(...sameMonth.map((r) => r.version)) + 1
      : 1;

  const status = result.isValid ? "VALIDATED" : "CONFLICTS_FOUND";
  const name = `${MONTH_NAMES[month - 1] ?? `Month ${month}`} ${year} — v${nextVersion}`;

  const [createdRoster] = await db
    .insert(rosters)
    .values({
      month,
      year,
      version: nextVersion,
      name,
      status,
      coveragePercent: result.coverage.coveragePercent,
      totalConflicts: result.conflicts.length,
      criticalConflicts: result.criticalConflicts,
      softScore: result.softScore,
      createdBy: actor,
      notes: result.isValid
        ? "All mandatory constraints & coverage rules satisfied."
        : `${result.criticalConflicts} critical conflict(s) detected and flagged for review.`,
    })
    .returning();

  if (result.entries.length > 0) {
    // Insert in batches of 200 to stay well within query parameter limits
    for (let i = 0; i < result.entries.length; i += 200) {
      const batch = result.entries.slice(i, i + 200);
      await db.insert(rosterEntries).values(
        batch.map((e) => ({
          rosterId: createdRoster.id,
          employeeId: e.employeeId,
          date: e.date,
          status: e.status,
          brandId: e.brandId,
          processId: e.processId,
          assignedAllocations: e.assignedAllocations,
          isManualOverride: e.isManualOverride,
          overrideReason: e.overrideReason,
          notes: e.notes,
        }))
      );
    }
  }

  if (result.conflicts.length > 0) {
    for (let i = 0; i < result.conflicts.length; i += 100) {
      const batch = result.conflicts.slice(i, i + 100);
      await db.insert(schedulingConflicts).values(
        batch.map((c) => ({
          rosterId: createdRoster.id,
          severity: c.severity,
          category: c.category,
          date: c.date,
          employeeId: c.employeeId,
          brandId: c.brandId,
          processId: c.processId,
          explanation: c.explanation,
          suggestedResolution: c.suggestedResolution,
          recommendedBackups: c.recommendedBackups,
          isResolved: false,
        }))
      );
    }
  }

  await db.insert(rosterAuditLogs).values({
    rosterId: createdRoster.id,
    action: "GENERATE_ROSTER",
    actor,
    summary: `Generated ${name} (${result.coverage.coveragePercent}% coverage, ${result.criticalConflicts} critical conflicts, ${result.warningConflicts} warnings).`,
    beforeState: null,
    afterState: {
      coveragePercent: result.coverage.coveragePercent,
      criticalConflicts: result.criticalConflicts,
      totalConflicts: result.conflicts.length,
      softScore: result.softScore,
      status,
    },
  });

  return {
    roster: createdRoster,
    result,
  };
}

async function persistValidatedState(
  db: AppDatabase,
  rosterId: number,
  entries: GeneratedRosterEntry[],
  year: number,
  month: number,
  action: string,
  actor: string,
  summary: string,
  beforeState: Record<string, unknown> | null,
  afterExtra?: Record<string, unknown>
) {
  const input = await loadSchedulingInput(db, year, month);
  const validation = validateRoster(input, entries);

  const [existingRoster] = await db
    .select()
    .from(rosters)
    .where(eq(rosters.id, rosterId));

  const newStatus =
    validation.criticalConflicts > 0
      ? "CONFLICTS_FOUND"
      : existingRoster?.status === "PUBLISHED"
        ? "PUBLISHED"
        : "VALIDATED";

  // Replace entries & conflicts atomically enough for app state
  await db.delete(rosterEntries).where(eq(rosterEntries.rosterId, rosterId));
  for (let i = 0; i < entries.length; i += 200) {
    const batch = entries.slice(i, i + 200);
    await db.insert(rosterEntries).values(
      batch.map((e) => ({
        rosterId,
        employeeId: e.employeeId,
        date: e.date,
        status: e.status,
        brandId: e.brandId,
        processId: e.processId,
        assignedAllocations: e.assignedAllocations,
        isManualOverride: e.isManualOverride,
        overrideReason: e.overrideReason,
        notes: e.notes,
      }))
    );
  }

  await db
    .delete(schedulingConflicts)
    .where(eq(schedulingConflicts.rosterId, rosterId));
  if (validation.conflicts.length > 0) {
    for (let i = 0; i < validation.conflicts.length; i += 100) {
      const batch = validation.conflicts.slice(i, i + 100);
      await db.insert(schedulingConflicts).values(
        batch.map((c) => ({
          rosterId,
          severity: c.severity,
          category: c.category,
          date: c.date,
          employeeId: c.employeeId,
          brandId: c.brandId,
          processId: c.processId,
          explanation: c.explanation,
          suggestedResolution: c.suggestedResolution,
          recommendedBackups: c.recommendedBackups,
          isResolved: false,
        }))
      );
    }
  }

  const [updatedRoster] = await db
    .update(rosters)
    .set({
      status: newStatus,
      coveragePercent: validation.coverage.coveragePercent,
      totalConflicts: validation.conflicts.length,
      criticalConflicts: validation.criticalConflicts,
      softScore: validation.softScore,
      notes:
        validation.criticalConflicts === 0
          ? "Validated with 0 critical conflicts."
          : `${validation.criticalConflicts} critical conflict(s) require attention.`,
    })
    .where(eq(rosters.id, rosterId))
    .returning();

  await db.insert(rosterAuditLogs).values({
    rosterId,
    action,
    actor,
    summary,
    beforeState,
    afterState: {
      coveragePercent: validation.coverage.coveragePercent,
      criticalConflicts: validation.criticalConflicts,
      totalConflicts: validation.conflicts.length,
      status: newStatus,
      ...(afterExtra ?? {}),
    },
  });

  return {
    roster: updatedRoster,
    validation,
  };
}

export async function revalidateRosterInDb(
  db: AppDatabase,
  rosterId: number,
  actor = "Operations Manager"
) {
  const [roster] = await db
    .select()
    .from(rosters)
    .where(eq(rosters.id, rosterId));
  if (!roster) throw new Error("Roster not found");

  const entryRows = await db
    .select()
    .from(rosterEntries)
    .where(eq(rosterEntries.rosterId, rosterId));

  const entries: GeneratedRosterEntry[] = entryRows.map((r) => ({
    employeeId: r.employeeId,
    date: r.date,
    status: r.status,
    brandId: r.brandId,
    processId: r.processId,
    assignedAllocations: r.assignedAllocations ?? [],
    isManualOverride: r.isManualOverride,
    overrideReason: r.overrideReason,
    notes: r.notes,
  }));

  const beforeState = {
    coveragePercent: roster.coveragePercent,
    criticalConflicts: roster.criticalConflicts,
    totalConflicts: roster.totalConflicts,
    status: roster.status,
  };

  return persistValidatedState(
    db,
    rosterId,
    entries,
    roster.year,
    roster.month,
    "REVALIDATE_ROSTER",
    actor,
    `Live revalidation completed for ${roster.name}.`,
    beforeState
  );
}

export async function applyManualChangeInDb(
  db: AppDatabase,
  rosterId: number,
  change: {
    employeeId: number;
    date: string;
    status: RosterEntryStatus;
    assignedAllocations?: AllocationSlot[];
    reason?: string;
    actor?: string;
  }
) {
  const [roster] = await db
    .select()
    .from(rosters)
    .where(eq(rosters.id, rosterId));
  if (!roster) throw new Error("Roster not found");

  const input = await loadSchedulingInput(db, roster.year, roster.month);
  const entryRows = await db
    .select()
    .from(rosterEntries)
    .where(eq(rosterEntries.rosterId, rosterId));

  const currentEntries: GeneratedRosterEntry[] = entryRows.map((r) => ({
    employeeId: r.employeeId,
    date: r.date,
    status: r.status,
    brandId: r.brandId,
    processId: r.processId,
    assignedAllocations: r.assignedAllocations ?? [],
    isManualOverride: r.isManualOverride,
    overrideReason: r.overrideReason,
    notes: r.notes,
  }));

  const updateRes = applyManualScheduleChange(input, currentEntries, change);

  // Also persist availability override if status changed to UNAVAILABLE
  if (change.status === "UNAVAILABLE") {
    const existingAvail = await db
      .select()
      .from(employeeAvailability)
      .where(eq(employeeAvailability.employeeId, change.employeeId));
    const match = existingAvail.find((a) => a.date === change.date);
    if (match) {
      await db
        .update(employeeAvailability)
        .set({
          status: "UNAVAILABLE",
          reason: change.reason || "Marked unavailable via Roster Planner",
        })
        .where(eq(employeeAvailability.id, match.id));
    } else {
      await db.insert(employeeAvailability).values({
        employeeId: change.employeeId,
        date: change.date,
        status: "UNAVAILABLE",
        reason: change.reason || "Marked unavailable via Roster Planner",
        updatedBy: change.actor || "Operations Manager",
      });
    }
  }

  const emp = input.employees.find((e) => e.id === change.employeeId);
  const saved = await persistValidatedState(
    db,
    rosterId,
    updateRes.entries,
    roster.year,
    roster.month,
    "MANUAL_SCHEDULE_EDIT",
    change.actor || "Operations Manager",
    `Updated ${emp?.name ?? `Employee #${change.employeeId}`} on ${change.date} to ${change.status}. Coverage: ${updateRes.beforeCoveragePercent}% → ${updateRes.afterCoveragePercent}%.`,
    {
      coveragePercent: updateRes.beforeCoveragePercent,
      criticalConflicts: updateRes.beforeCriticalConflicts,
      diffs: updateRes.diffs,
    },
    {
      diffs: updateRes.diffs,
    }
  );

  return {
    ...saved,
    diffs: updateRes.diffs,
    beforeCoveragePercent: updateRes.beforeCoveragePercent,
    afterCoveragePercent: updateRes.afterCoveragePercent,
    beforeCriticalConflicts: updateRes.beforeCriticalConflicts,
    afterCriticalConflicts: updateRes.afterCriticalConflicts,
  };
}

export async function assignBackupInDb(
  db: AppDatabase,
  rosterId: number,
  params: {
    backupEmployeeId: number;
    date: string;
    brandId: number;
    processId: number;
    shiftWindow?: ShiftWindow;
    reason?: string;
    actor?: string;
  }
) {
  const [roster] = await db
    .select()
    .from(rosters)
    .where(eq(rosters.id, rosterId));
  if (!roster) throw new Error("Roster not found");

  const input = await loadSchedulingInput(db, roster.year, roster.month);
  const entryRows = await db
    .select()
    .from(rosterEntries)
    .where(eq(rosterEntries.rosterId, rosterId));

  const currentEntries: GeneratedRosterEntry[] = entryRows.map((r) => ({
    employeeId: r.employeeId,
    date: r.date,
    status: r.status,
    brandId: r.brandId,
    processId: r.processId,
    assignedAllocations: r.assignedAllocations ?? [],
    isManualOverride: r.isManualOverride,
    overrideReason: r.overrideReason,
    notes: r.notes,
  }));

  const updateRes = assignBackupToGap(input, currentEntries, params);
  const backupEmp = input.employees.find((e) => e.id === params.backupEmployeeId);
  const brand = input.brands.find((b) => b.id === params.brandId);
  const proc = input.processes.find((p) => p.id === params.processId);

  const saved = await persistValidatedState(
    db,
    rosterId,
    updateRes.entries,
    roster.year,
    roster.month,
    "BACKUP_REASSIGNMENT",
    params.actor || "Operations Manager",
    `Assigned backup ${backupEmp?.name ?? params.backupEmployeeId} to ${brand?.name ?? params.brandId} (${proc?.code ?? params.processId}) on ${params.date}. Critical conflicts: ${updateRes.beforeCriticalConflicts} → ${updateRes.afterCriticalConflicts}.`,
    {
      coveragePercent: updateRes.beforeCoveragePercent,
      criticalConflicts: updateRes.beforeCriticalConflicts,
      diffs: updateRes.diffs,
    },
    {
      diffs: updateRes.diffs,
    }
  );

  return {
    ...saved,
    diffs: updateRes.diffs,
    beforeCoveragePercent: updateRes.beforeCoveragePercent,
    afterCoveragePercent: updateRes.afterCoveragePercent,
    beforeCriticalConflicts: updateRes.beforeCriticalConflicts,
    afterCriticalConflicts: updateRes.afterCriticalConflicts,
  };
}

export async function regenerateAffectedInDb(
  db: AppDatabase,
  rosterId: number,
  affectedDates?: string[],
  actor = "Operations Manager"
) {
  const [roster] = await db
    .select()
    .from(rosters)
    .where(eq(rosters.id, rosterId));
  if (!roster) throw new Error("Roster not found");

  const input = await loadSchedulingInput(db, roster.year, roster.month);
  const entryRows = await db
    .select()
    .from(rosterEntries)
    .where(eq(rosterEntries.rosterId, rosterId));

  const currentEntries: GeneratedRosterEntry[] = entryRows.map((r) => ({
    employeeId: r.employeeId,
    date: r.date,
    status: r.status,
    brandId: r.brandId,
    processId: r.processId,
    assignedAllocations: r.assignedAllocations ?? [],
    isManualOverride: r.isManualOverride,
    overrideReason: r.overrideReason,
    notes: r.notes,
  }));

  const updateRes = regenerateAffectedDates(input, currentEntries, affectedDates);
  const saved = await persistValidatedState(
    db,
    rosterId,
    updateRes.entries,
    roster.year,
    roster.month,
    "LOCALIZED_REGENERATE",
    actor,
    `Localized regeneration across ${affectedDates?.length ? affectedDates.join(", ") : "affected dates"}. Coverage: ${updateRes.beforeCoveragePercent}% → ${updateRes.afterCoveragePercent}%.`,
    {
      coveragePercent: updateRes.beforeCoveragePercent,
      criticalConflicts: updateRes.beforeCriticalConflicts,
    },
    {
      diffs: updateRes.diffs,
    }
  );

  return {
    ...saved,
    diffs: updateRes.diffs,
    beforeCoveragePercent: updateRes.beforeCoveragePercent,
    afterCoveragePercent: updateRes.afterCoveragePercent,
    beforeCriticalConflicts: updateRes.beforeCriticalConflicts,
    afterCriticalConflicts: updateRes.afterCriticalConflicts,
  };
}

export async function publishRosterInDb(
  db: AppDatabase,
  rosterId: number,
  actor = "Operations Manager"
) {
  const revalidated = await revalidateRosterInDb(db, rosterId, actor);
  if (revalidated.validation.criticalConflicts > 0) {
    throw new Error(
      `Cannot publish invalid roster: ${revalidated.validation.criticalConflicts} critical conflict(s) remain unresolved.`
    );
  }

  const [published] = await db
    .update(rosters)
    .set({
      status: "PUBLISHED",
      publishedAt: new Date(),
    })
    .where(eq(rosters.id, rosterId))
    .returning();

  await db.insert(rosterAuditLogs).values({
    rosterId,
    action: "PUBLISH_ROSTER",
    actor,
    summary: `Published ${published.name} with ${published.coveragePercent}% coverage and 0 critical conflicts.`,
    beforeState: { status: revalidated.roster.status },
    afterState: { status: "PUBLISHED" },
  });

  return published;
}

export async function getLatestRosterId(db: AppDatabase): Promise<number | null> {
  const rows = await db
    .select()
    .from(rosters)
    .orderBy(desc(rosters.year), desc(rosters.month), desc(rosters.version))
    .limit(1);
  return rows[0]?.id ?? null;
}
