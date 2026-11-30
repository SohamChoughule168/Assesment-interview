import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import {
  brands,
  brandProcessRules,
  employees,
  operationalPods,
  processes,
  rosterEntries,
  rosters,
  schedulingConflicts,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import * as XLSX from "xlsx";
import { loadSchedulingInput } from "@/lib/services/rosterService";
import {
  buildHolidaySet,
  getDatesInMonth,
  getRequiredStaffForDate,
  isRuleOperatingOnDate,
} from "@/lib/scheduling/calendar";

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const escapeCell = (v: unknown) => {
    const s = String(v ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  return [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => headers.map((h) => escapeCell(r[h])).join(",")),
  ].join("\r\n");
}

export async function GET(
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

    const format = req.nextUrl.searchParams.get("format") || "csv";
    const type = req.nextUrl.searchParams.get("type") || "roster";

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
      empRows,
      brandRows,
      procRows,
      podRows,
      ruleRows,
      input,
    ] = await Promise.all([
      db.select().from(rosterEntries).where(eq(rosterEntries.rosterId, rosterId)),
      db
        .select()
        .from(schedulingConflicts)
        .where(eq(schedulingConflicts.rosterId, rosterId)),
      db.select().from(employees),
      db.select().from(brands),
      db.select().from(processes),
      db.select().from(operationalPods),
      db.select().from(brandProcessRules),
      loadSchedulingInput(db, roster.year, roster.month),
    ]);

    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const brandMap = new Map(brandRows.map((b) => [b.id, b]));
    const procMap = new Map(procRows.map((p) => [p.id, p]));
    const podMap = new Map(podRows.map((p) => [p.id, p]));
    const dates = getDatesInMonth(roster.year, roster.month);
    const holidayMap = buildHolidaySet(input.holidays);

    let rows: Record<string, unknown>[] = [];

    if (type === "roster") {
      rows = entryRows.map((e) => {
        const emp = empMap.get(e.employeeId);
        const pod = emp ? podMap.get(emp.podId) : null;
        const allocText = (e.assignedAllocations ?? [])
          .map(
            (s) =>
              `${brandMap.get(s.brandId)?.code ?? s.brandId}:${procMap.get(s.processId)?.code ?? s.processId}`
          )
          .join(" | ");
        return {
          Date: e.date,
          EmployeeCode: emp?.employeeCode ?? "",
          EmployeeName: emp?.name ?? "",
          Pod: pod?.name ?? "",
          Status: e.status,
          Allocations: allocText || "-",
          ManualOverride: e.isManualOverride ? "Yes" : "No",
          Notes: e.notes,
        };
      });
    } else if (type === "attendance") {
      rows = empRows
        .filter((e) => e.isActive)
        .map((emp) => {
          const empEntries = entryRows.filter((e) => e.employeeId === emp.id);
          const working = empEntries.filter((e) => e.status === "WORKING").length;
          const weeklyOff = empEntries.filter(
            (e) => e.status === "WEEKLY_OFF"
          ).length;
          const holiday = empEntries.filter((e) => e.status === "HOLIDAY").length;
          const leave = empEntries.filter((e) => e.status === "LEAVE").length;
          const compOff = empEntries.filter((e) => e.status === "COMP_OFF").length;
          const unavailable = empEntries.filter(
            (e) => e.status === "UNAVAILABLE"
          ).length;
          return {
            EmployeeCode: emp.employeeCode,
            EmployeeName: emp.name,
            Role: emp.role,
            Pod: podMap.get(emp.podId)?.name ?? "",
            WorkingDays: working,
            WeeklyOffs: weeklyOff,
            PublicHolidays: holiday,
            Leaves: leave,
            CompOffs: compOff,
            UnavailableDays: unavailable,
            UtilizationPercent:
              dates.length > 0 ? Math.round((working / dates.length) * 1000) / 10 : 0,
          };
        });
    } else if (type === "brand_coverage") {
      rows = brandRows
        .filter((b) => b.isActive)
        .map((brand) => {
          const rules = ruleRows.filter(
            (r) => r.brandId === brand.id && r.isActive
          );
          let requiredSlots = 0;
          let coveredSlots = 0;
          let gapDays = 0;

          for (const date of dates) {
            let dayHasGap = false;
            for (const rule of rules) {
              if (!isRuleOperatingOnDate(rule, brand, date, holidayMap)) continue;
              const reqCount = getRequiredStaffForDate(
                rule,
                input.coverageRequirements,
                date
              );
              const covCount = entryRows.filter(
                (e) =>
                  e.date === date &&
                  e.status === "WORKING" &&
                  (e.assignedAllocations ?? []).some(
                    (s) => s.brandId === brand.id && s.processId === rule.processId
                  )
              ).length;
              requiredSlots += reqCount;
              coveredSlots += Math.min(reqCount, covCount);
              if (covCount < reqCount) dayHasGap = true;
            }
            if (dayHasGap) gapDays++;
          }

          return {
            BrandCode: brand.code,
            BrandName: brand.name,
            Tier: brand.tier,
            OperatingCalendar: brand.operatingCalendarType,
            ProcessesCount: rules.length,
            RequiredSlots: requiredSlots,
            CoveredSlots: coveredSlots,
            CoveragePercent:
              requiredSlots > 0
                ? Math.round((coveredSlots / requiredSlots) * 1000) / 10
                : 100,
            GapDays: gapDays,
          };
        });
    } else if (type === "process_staffing") {
      rows = procRows.map((proc) => {
        const rules = ruleRows.filter(
          (r) => r.processId === proc.id && r.isActive
        );
        let requiredSlots = 0;
        let coveredSlots = 0;
        for (const rule of rules) {
          const brand = brandMap.get(rule.brandId);
          if (!brand) continue;
          for (const date of dates) {
            if (!isRuleOperatingOnDate(rule, brand, date, holidayMap)) continue;
            const reqCount = getRequiredStaffForDate(
              rule,
              input.coverageRequirements,
              date
            );
            const covCount = entryRows.filter(
              (e) =>
                e.date === date &&
                e.status === "WORKING" &&
                (e.assignedAllocations ?? []).some(
                  (s) => s.brandId === brand.id && s.processId === proc.id
                )
            ).length;
            requiredSlots += reqCount;
            coveredSlots += Math.min(reqCount, covCount);
          }
        }
        return {
          ProcessCode: proc.code,
          ProcessName: proc.name,
          ActiveBrands: rules.length,
          RequiredStaffDays: requiredSlots,
          CoveredStaffDays: coveredSlots,
          CoveragePercent:
            requiredSlots > 0
              ? Math.round((coveredSlots / requiredSlots) * 1000) / 10
              : 100,
        };
      });
    } else if (type === "conflicts") {
      rows = conflictRows.map((c) => ({
        Date: c.date,
        Severity: c.severity,
        Category: c.category,
        Brand: c.brandId ? brandMap.get(c.brandId)?.name ?? "" : "-",
        Process: c.processId ? procMap.get(c.processId)?.name ?? "" : "-",
        Employee: c.employeeId ? empMap.get(c.employeeId)?.name ?? "" : "-",
        Explanation: c.explanation,
        SuggestedResolution: c.suggestedResolution,
        Resolved: c.isResolved ? "Yes" : "No",
      }));
    }

    const filenameBase = `roster-${roster.year}-${String(roster.month).padStart(2, "0")}-${type}`;

    if (format === "xlsx") {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: "No records" }]);
      XLSX.utils.book_append_sheet(wb, ws, type.slice(0, 31));
      const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filenameBase}.xlsx"`,
        },
      });
    }

    const csv = toCsv(rows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filenameBase}.csv"`,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
