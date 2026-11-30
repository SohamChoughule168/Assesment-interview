import { NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import {
  employees,
  brands,
  processes,
  operationalPods,
  rosters,
  schedulingConflicts,
  plannedLeaves,
  publicHolidays,
  rosterAuditLogs,
  employeeAssignments,
  rosterEntries,
} from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { loadSchedulingInput } from "@/lib/services/rosterService";
import { validateRoster } from "@/lib/scheduling/conflicts";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await ensureSeeded();

    const [
      empList,
      brandList,
      procList,
      podList,
      rosterList,
      leaveList,
      holidayList,
      auditList,
      assignList,
    ] = await Promise.all([
      db.select().from(employees),
      db.select().from(brands),
      db.select().from(processes),
      db.select().from(operationalPods),
      db.select().from(rosters).orderBy(desc(rosters.generatedAt)),
      db.select().from(plannedLeaves),
      db.select().from(publicHolidays),
      db.select().from(rosterAuditLogs).orderBy(desc(rosterAuditLogs.createdAt)).limit(10),
      db.select().from(employeeAssignments),
    ]);

    const latestRoster = rosterList[0] || null;
    let openConflicts: (typeof schedulingConflicts.$inferSelect)[] = [];
    let dailyCoverage: Array<{
      date: string;
      required: number;
      covered: number;
      percent: number;
    }> = [];

    if (latestRoster) {
      const [conflictRows, entryRows, input] = await Promise.all([
        db
          .select()
          .from(schedulingConflicts)
          .where(eq(schedulingConflicts.rosterId, latestRoster.id)),
        db
          .select()
          .from(rosterEntries)
          .where(eq(rosterEntries.rosterId, latestRoster.id)),
        loadSchedulingInput(db, latestRoster.year, latestRoster.month),
      ]);
      openConflicts = conflictRows;
      const validation = validateRoster(
        input,
        entryRows.map((r) => ({
          employeeId: r.employeeId,
          date: r.date,
          status: r.status,
          brandId: r.brandId,
          processId: r.processId,
          assignedAllocations: r.assignedAllocations ?? [],
          isManualOverride: r.isManualOverride,
          overrideReason: r.overrideReason,
          notes: r.notes,
        }))
      );
      dailyCoverage = validation.coverage.dailyCoverage;
    }

    const activeEmployees = empList.filter((e) => e.isActive);
    const activeBrands = brandList.filter((b) => b.isActive);
    const approvedLeaves = leaveList.filter((l) => l.status === "APPROVED");
    const pendingLeaves = leaveList.filter((l) => l.status === "PENDING");
    const empMap = new Map(empList.map((e) => [e.id, e]));

    const podBreakdown = podList.map((pod) => ({
      id: pod.id,
      name: pod.name,
      code: pod.code,
      employeeCount: activeEmployees.filter((e) => e.podId === pod.id).length,
    }));

    const brandStaffing = activeBrands.map((b) => {
      const empIds = new Set(
        assignList
          .filter((a) => a.brandId === b.id && a.assignmentRole !== "BACKUP")
          .map((a) => a.employeeId)
      );
      return {
        id: b.id,
        name: b.name,
        code: b.code,
        tier: b.tier,
        calendar: b.operatingCalendarType,
        assignedCount: empIds.size,
      };
    });

    const conflictMap = new Map<string, number>();
    for (const c of openConflicts) {
      conflictMap.set(c.category, (conflictMap.get(c.category) ?? 0) + 1);
    }

    return NextResponse.json({
      kpis: {
        totalEmployees: activeEmployees.length,
        totalBrands: activeBrands.length,
        activeProcesses: procList.length,
        operationalPods: podList.length,
        latestRosterCoverage: latestRoster
          ? Math.round(latestRoster.coveragePercent * 10) / 10
          : null,
        latestRosterStatus: latestRoster ? latestRoster.status : "NONE",
        latestRosterName: latestRoster ? latestRoster.name : null,
        latestRosterId: latestRoster ? latestRoster.id : null,
        latestRosterSoftScore: latestRoster ? latestRoster.softScore : null,
        openConflictsCount: openConflicts.filter((c) => !c.isResolved).length,
        criticalConflictsCount: openConflicts.filter(
          (c) => !c.isResolved && c.severity === "CRITICAL"
        ).length,
        employeesOnLeaveCount: approvedLeaves.length,
        pendingLeaveRequestsCount: pendingLeaves.length,
      },
      podBreakdown,
      brandStaffing,
      dailyCoverage,
      conflictBreakdown: Array.from(conflictMap.entries()).map(([category, count]) => ({
        category,
        count,
      })),
      approvedLeaves: approvedLeaves.map((l) => ({
        ...l,
        employeeName: empMap.get(l.employeeId)?.name ?? "",
      })),
      upcomingHolidays: holidayList.slice(0, 6),
      recentChanges: auditList,
      rosters: rosterList.slice(0, 5),
    });
  } catch (error) {
    console.error("Dashboard API error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
