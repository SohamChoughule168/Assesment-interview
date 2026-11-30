import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import {
  rosters,
  rosterEntries,
  schedulingConflicts,
  rosterAuditLogs,
  employees,
  brands,
  processes,
  operationalPods,
  podLeads,
  brandProcessRules,
  employeeAssignments,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { z } from "zod";
import {
  loadSchedulingInput,
  publishRosterInDb,
} from "@/lib/services/rosterService";
import { validateRoster } from "@/lib/scheduling/conflicts";
import {
  buildHolidaySet,
  getDatesInMonth,
  getRequiredStaffForDate,
  isRuleOperatingOnDate,
} from "@/lib/scheduling/calendar";

const patchRosterSchema = z.object({
  action: z.enum(["PUBLISH", "ARCHIVE"]),
  actor: z.string().default("Operations Manager"),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const rosterId = Number(id);
    if (isNaN(rosterId)) {
      return NextResponse.json({ error: "Invalid roster ID" }, { status: 400 });
    }

    const [roster] = await db
      .select()
      .from(rosters)
      .where(eq(rosters.id, rosterId));
    if (!roster) {
      return NextResponse.json({ error: "Roster not found" }, { status: 404 });
    }

    const [
      entryRows,
      conflictRows,
      auditRows,
      empRows,
      brandRows,
      procRows,
      podRows,
      leadRows,
      ruleRows,
      assignRows,
      input,
    ] = await Promise.all([
      db.select().from(rosterEntries).where(eq(rosterEntries.rosterId, rosterId)),
      db
        .select()
        .from(schedulingConflicts)
        .where(eq(schedulingConflicts.rosterId, rosterId)),
      db
        .select()
        .from(rosterAuditLogs)
        .where(eq(rosterAuditLogs.rosterId, rosterId))
        .orderBy(desc(rosterAuditLogs.createdAt)),
      db.select().from(employees),
      db.select().from(brands),
      db.select().from(processes),
      db.select().from(operationalPods),
      db.select().from(podLeads),
      db.select().from(brandProcessRules),
      db.select().from(employeeAssignments),
      loadSchedulingInput(db, roster.year, roster.month),
    ]);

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

    const dates = getDatesInMonth(roster.year, roster.month);
    const holidayMap = buildHolidaySet(input.holidays);

    // Build brand-process daily coverage matrix for UI
    const brandMap = new Map(brandRows.map((b) => [b.id, b]));
    const procMap = new Map(procRows.map((p) => [p.id, p]));
    const empMap = new Map(empRows.map((e) => [e.id, e]));

    const coverageMatrix = ruleRows
      .filter((r) => r.isActive)
      .map((rule) => {
        const brand = brandMap.get(rule.brandId);
        const proc = procMap.get(rule.processId);
        if (!brand || !proc) return null;

        const days = dates.map((date) => {
          const operating = isRuleOperatingOnDate(rule, brand, date, holidayMap);
          const required = operating
            ? getRequiredStaffForDate(rule, input.coverageRequirements, date)
            : 0;
          const assignedStaff = entryRows
            .filter(
              (e) =>
                e.date === date &&
                e.status === "WORKING" &&
                (e.assignedAllocations ?? []).some(
                  (s) => s.brandId === brand.id && s.processId === proc.id
                )
            )
            .map((e) => ({
              employeeId: e.employeeId,
              name: empMap.get(e.employeeId)?.name ?? "",
            }));

          return {
            date,
            operating,
            required,
            covered: assignedStaff.length,
            staff: assignedStaff,
          };
        });

        return {
          ruleId: rule.id,
          brandId: brand.id,
          brandCode: brand.code,
          brandName: brand.name,
          processId: proc.id,
          processCode: proc.code,
          processName: proc.name,
          operatingCalendarType: rule.operatingCalendarType,
          minStaffRequired: rule.minStaffRequired,
          shiftWindow: rule.shiftWindow,
          days,
        };
      })
      .filter(Boolean);

    return NextResponse.json({
      roster,
      dates,
      holidays: input.holidays,
      entries: entryRows,
      conflicts: conflictRows,
      auditLogs: auditRows,
      dailyCoverage: validation.coverage.dailyCoverage,
      coverageMatrix,
      meta: {
        employees: empRows,
        brands: brandRows,
        processes: procRows,
        pods: podRows,
        podLeads: leadRows,
        rules: ruleRows,
        assignments: assignRows,
      },
    });
  } catch (error) {
    console.error("Get roster error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const rosterId = Number(id);
    if (isNaN(rosterId)) {
      return NextResponse.json({ error: "Invalid roster ID" }, { status: 400 });
    }

    const body = await req.json();
    const parsed = patchRosterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    if (parsed.data.action === "PUBLISH") {
      try {
        const published = await publishRosterInDb(db, rosterId, parsed.data.actor);
        return NextResponse.json(published);
      } catch (err) {
        return NextResponse.json({ error: (err as Error).message }, { status: 422 });
      }
    }

    const [archived] = await db
      .update(rosters)
      .set({ status: "ARCHIVED" })
      .where(eq(rosters.id, rosterId))
      .returning();

    return NextResponse.json(archived);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
