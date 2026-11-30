import {
  areAllocationsCompatible,
  buildHolidaySet,
  getDatesInMonth,
  getDayName,
  getDayOfWeek,
  getRequiredStaffForDate,
  groupDatesIntoWeeks,
  isRuleOperatingOnDate,
} from "./calendar";
import {
  isEmployeeBlockedOnDate,
  recommendBackupResources,
} from "./recommendations";
import type {
  CoverageSummary,
  DetectedConflict,
  GeneratedRosterEntry,
  SchedulingInput,
} from "./types";

export interface ValidationOutput {
  conflicts: DetectedConflict[];
  coverage: CoverageSummary;
  softScore: number;
  criticalConflicts: number;
  warningConflicts: number;
  isValid: boolean;
}

export function validateRoster(
  input: SchedulingInput,
  entries: GeneratedRosterEntry[]
): ValidationOutput {
  const conflicts: DetectedConflict[] = [];
  const dates = getDatesInMonth(input.year, input.month);
  const holidayMap = buildHolidaySet(input.holidays);

  const empMap = new Map(input.employees.map((e) => [e.id, e]));
  const brandMap = new Map(input.brands.map((b) => [b.id, b]));
  const procMap = new Map(input.processes.map((p) => [p.id, p]));

  const entriesByEmpDate = new Map<string, GeneratedRosterEntry>();
  for (const entry of entries) {
    entriesByEmpDate.set(`${entry.employeeId}:${entry.date}`, entry);
  }

  // 1. Structural Insufficient Allocation Check (per active BrandProcessRule)
  for (const rule of input.brandProcessRules) {
    if (!rule.isActive) continue;
    const brand = brandMap.get(rule.brandId);
    const proc = procMap.get(rule.processId);
    if (!brand || !brand.isActive || !proc) continue;

    const qualifiedAssigns = input.assignments.filter(
      (a) =>
        a.brandId === rule.brandId &&
        a.processId === rule.processId &&
        empMap.get(a.employeeId)?.isActive
    );

    if (qualifiedAssigns.length < rule.minStaffRequired) {
      conflicts.push({
        severity: "CRITICAL",
        category: "INSUFFICIENT_ALLOCATION",
        date: dates[0],
        employeeId: null,
        brandId: brand.id,
        processId: proc.id,
        explanation: `${brand.name} — ${proc.name} requires at least ${rule.minStaffRequired} staff, but only ${qualifiedAssigns.length} employee(s) are assigned.`,
        suggestedResolution: `Assign ${rule.minStaffRequired - qualifiedAssigns.length} additional qualified employee(s) to ${brand.name} (${proc.code}).`,
        recommendedBackups: recommendBackupResources({
          date: dates[0],
          brandId: brand.id,
          processId: proc.id,
          shiftWindow: rule.shiftWindow,
          input,
          entriesByEmpDate,
          datesInMonth: dates,
        }),
      });
    }
  }

  // 2. Entry-level checks: Unavailable Assigned, Leave Conflict, Overlapping Responsibilities
  for (const entry of entries) {
    const emp = empMap.get(entry.employeeId);
    if (!emp || !emp.isActive) continue;

    if (entry.status === "WORKING") {
      // Check explicit unavailability
      const avail = input.availability.find(
        (a) => a.employeeId === emp.id && a.date === entry.date
      );
      if (avail && avail.status === "UNAVAILABLE") {
        conflicts.push({
          severity: "CRITICAL",
          category: "UNAVAILABLE_ASSIGNED",
          date: entry.date,
          employeeId: emp.id,
          brandId: entry.brandId,
          processId: entry.processId,
          explanation: `${emp.name} is scheduled WORKING on ${entry.date} despite being marked UNAVAILABLE (${avail.reason || "No reason"}).`,
          suggestedResolution: `Change ${emp.name}'s status to UNAVAILABLE on ${entry.date} and reassign their brand/process coverage to an available backup.`,
          recommendedBackups:
            entry.brandId && entry.processId
              ? recommendBackupResources({
                  date: entry.date,
                  brandId: entry.brandId,
                  processId: entry.processId,
                  shiftWindow: "GENERAL",
                  input,
                  entriesByEmpDate,
                  datesInMonth: dates,
                })
              : [],
        });
      }

      // Check approved leaves & comp-offs
      const leave = input.leaves.find(
        (l) =>
          l.employeeId === emp.id &&
          l.status === "APPROVED" &&
          l.startDate <= entry.date &&
          l.endDate >= entry.date
      );
      if (leave) {
        conflicts.push({
          severity: "CRITICAL",
          category: "LEAVE_CONFLICT",
          date: entry.date,
          employeeId: emp.id,
          brandId: entry.brandId,
          processId: entry.processId,
          explanation: `${emp.name} is scheduled WORKING on ${entry.date} during approved ${leave.leaveType} leave (${leave.startDate} to ${leave.endDate}).`,
          suggestedResolution: `Mark ${emp.name} as LEAVE on ${entry.date} and allocate a backup resource.`,
          recommendedBackups: [],
        });
      }

      const compOff = input.compOffs.find(
        (c) =>
          c.employeeId === emp.id &&
          (c.status === "APPROVED" || c.status === "USED") &&
          c.compOffDate === entry.date
      );
      if (compOff) {
        conflicts.push({
          severity: "CRITICAL",
          category: "LEAVE_CONFLICT",
          date: entry.date,
          employeeId: emp.id,
          brandId: entry.brandId,
          processId: entry.processId,
          explanation: `${emp.name} is scheduled WORKING on ${entry.date} which is an approved Comp-Off (earned ${compOff.earnedDate}).`,
          suggestedResolution: `Mark ${emp.name} as COMP_OFF on ${entry.date} and reassign coverage.`,
          recommendedBackups: [],
        });
      }

      // Check overlapping incompatible shifts / >2 simultaneous brands
      const slots = entry.assignedAllocations ?? [];
      for (let i = 0; i < slots.length; i++) {
        const prefix = slots.slice(0, i);
        const check = areAllocationsCompatible(prefix, slots[i]);
        if (!check.compatible) {
          conflicts.push({
            severity: "CRITICAL",
            category: "OVERLAPPING_RESPONSIBILITIES",
            date: entry.date,
            employeeId: emp.id,
            brandId: slots[i].brandId,
            processId: slots[i].processId,
            explanation: `${emp.name} has overlapping/incompatible responsibilities on ${entry.date}: ${check.reason}.`,
            suggestedResolution: `Split conflicting shift or cross-brand allocation for ${emp.name} on ${entry.date} to another team member.`,
            recommendedBackups: recommendBackupResources({
              date: entry.date,
              brandId: slots[i].brandId,
              processId: slots[i].processId,
              shiftWindow: slots[i].shiftWindow,
              input,
              entriesByEmpDate,
              datesInMonth: dates,
            }),
          });
          break;
        }
      }

      // Check preferred weekly off violation (Soft Constraint -> WARNING)
      const dow = getDayOfWeek(entry.date);
      const preferredOffDays = new Set<number>(emp.preferredWeeklyOffDays ?? []);
      for (const wo of input.weeklyOffs) {
        if (wo.employeeId === emp.id && wo.isPreferred) {
          preferredOffDays.add(wo.dayOfWeek);
        }
      }
      if (preferredOffDays.has(dow) && slots.length > 0) {
        conflicts.push({
          severity: "WARNING",
          category: "PREFERENCE_VIOLATION",
          date: entry.date,
          employeeId: emp.id,
          brandId: entry.brandId,
          processId: entry.processId,
          explanation: `${emp.name} is scheduled to work on their preferred weekly-off day (${getDayName(dow)}, ${entry.date}) to meet operational coverage.`,
          suggestedResolution: `If an alternate resource is available, swap ${emp.name}'s off-day to ${getDayName(dow)}.`,
          recommendedBackups: [],
        });
      }
    }
  }

  // 3. Weekly-Off Quota & Max Consecutive Days Check
  const weeks = groupDatesIntoWeeks(dates);
  for (const emp of input.employees) {
    if (!emp.isActive) continue;

    // Rolling consecutive working days check
    let consecutive = 0;
    for (const date of dates) {
      const entry = entriesByEmpDate.get(`${emp.id}:${date}`);
      if (entry?.status === "WORKING") {
        consecutive++;
        if (consecutive > emp.maxConsecutiveDays) {
          conflicts.push({
            severity: "CRITICAL",
            category: "WEEKLY_OFF_VIOLATION",
            date,
            employeeId: emp.id,
            brandId: entry.brandId,
            processId: entry.processId,
            explanation: `${emp.name} is scheduled for ${consecutive} consecutive working days ending ${date}, exceeding the limit of ${emp.maxConsecutiveDays} days.`,
            suggestedResolution: `Assign a weekly off or comp-off to ${emp.name} within this 7-day stretch and cover with a backup.`,
            recommendedBackups:
              entry.brandId && entry.processId
                ? recommendBackupResources({
                    date,
                    brandId: entry.brandId,
                    processId: entry.processId,
                    shiftWindow: "GENERAL",
                    input,
                    entriesByEmpDate,
                    datesInMonth: dates,
                  })
                : [],
          });
        }
      } else {
        consecutive = 0;
      }
    }

    // Full calendar week minimum off-day check
    for (const weekDates of weeks) {
      if (weekDates.length < 7) continue;
      const nonWorkingCount = weekDates.filter((d) => {
        const e = entriesByEmpDate.get(`${emp.id}:${d}`);
        return !e || e.status !== "WORKING";
      }).length;
      if (nonWorkingCount < emp.weeklyOffCount) {
        conflicts.push({
          severity: "CRITICAL",
          category: "WEEKLY_OFF_VIOLATION",
          date: weekDates[weekDates.length - 1],
          employeeId: emp.id,
          brandId: null,
          processId: null,
          explanation: `${emp.name} has only ${nonWorkingCount} off/non-working day(s) during the week of ${weekDates[0]} to ${weekDates[6]} (requires ${emp.weeklyOffCount}).`,
          suggestedResolution: `Grant at least ${emp.weeklyOffCount} weekly off day(s) in this week and assign backup coverage if needed.`,
          recommendedBackups: [],
        });
      }
    }
  }

  // 4. Daily Brand & Process Coverage Check + Multi-Brand Gap Attribution
  let totalRequiredSlots = 0;
  let totalCoveredSlots = 0;
  const dailyCoverage: CoverageSummary["dailyCoverage"] = [];

  for (const date of dates) {
    let dayRequired = 0;
    let dayCovered = 0;

    // Build map of covered count per (brandId, processId) on this date
    const coveredCountMap = new Map<string, number>();
    for (const emp of input.employees) {
      if (!emp.isActive) continue;
      const entry = entriesByEmpDate.get(`${emp.id}:${date}`);
      if (!entry || entry.status !== "WORKING") continue;

      // Only count valid working employees (still count coverage from entry allocations unless unavailable/leave)
      const blocked = isEmployeeBlockedOnDate(emp.id, date, input);
      if (blocked.blocked) continue;

      for (const slot of entry.assignedAllocations ?? []) {
        const key = `${slot.brandId}:${slot.processId}`;
        coveredCountMap.set(key, (coveredCountMap.get(key) ?? 0) + 1);
      }
    }

    // Track per-brand totals on this date
    const brandDayStatus = new Map<
      number,
      { required: number; covered: number; understaffedProcesses: number[] }
    >();

    for (const rule of input.brandProcessRules) {
      const brand = brandMap.get(rule.brandId);
      const proc = procMap.get(rule.processId);
      if (!brand || !proc) continue;

      if (!isRuleOperatingOnDate(rule, brand, date, holidayMap)) continue;
      const required = getRequiredStaffForDate(rule, input.coverageRequirements, date);
      if (required <= 0) continue;

      const covered = coveredCountMap.get(`${brand.id}:${proc.id}`) ?? 0;
      const effectiveCovered = Math.min(covered, required);

      dayRequired += required;
      dayCovered += effectiveCovered;
      totalRequiredSlots += required;
      totalCoveredSlots += effectiveCovered;

      const bState = brandDayStatus.get(brand.id) ?? {
        required: 0,
        covered: 0,
        understaffedProcesses: [],
      };
      bState.required += required;
      bState.covered += covered;
      if (covered < required) {
        bState.understaffedProcesses.push(proc.id);
      }
      brandDayStatus.set(brand.id, bState);

      if (covered < required) {
        // Determine primary assigned employees who are off/unavailable on this date
        const assignedForRule = input.assignments.filter(
          (a) => a.brandId === brand.id && a.processId === proc.id
        );
        const offReasons = assignedForRule
          .map((a) => {
            const emp = empMap.get(a.employeeId);
            const e = entriesByEmpDate.get(`${a.employeeId}:${date}`);
            if (!emp) return null;
            const block = isEmployeeBlockedOnDate(emp.id, date, input);
            if (block.blocked) return `${emp.name} (${block.reason})`;
            if (e && e.status !== "WORKING") return `${emp.name} (${e.status})`;
            return `${emp.name} (assigned elsewhere)`;
          })
          .filter(Boolean)
          .join(", ");

        const backups = recommendBackupResources({
          date,
          brandId: brand.id,
          processId: proc.id,
          shiftWindow: rule.shiftWindow,
          input,
          entriesByEmpDate,
          datesInMonth: dates,
        });

        const topBackupText =
          backups.length > 0
            ? `Recommended backup: ${backups[0].name} (${backups[0].reason}).`
            : "No unassigned qualified backup available in current pool; reassign a cross-trained floater or pod lead.";

        conflicts.push({
          severity: "CRITICAL",
          category: covered === 0 ? "BRAND_NO_COVERAGE" : "PROCESS_UNDERSTAFFED",
          date,
          employeeId:
            assignedForRule.length === 1 ? assignedForRule[0].employeeId : null,
          brandId: brand.id,
          processId: proc.id,
          explanation: `${brand.name} — ${proc.name} requires ${required} staff on ${date}, but only ${covered} active resource(s) covered it.${offReasons ? ` Unavailable/off: ${offReasons}.` : ""}`,
          suggestedResolution: topBackupText,
          recommendedBackups: backups,
        });
      }
    }

    // Check Multi-Brand Gaps caused by a single employee being unavailable/on-leave/off on `date`
    for (const emp of input.employees) {
      if (!emp.isActive) continue;
      const entry = entriesByEmpDate.get(`${emp.id}:${date}`);
      const block = isEmployeeBlockedOnDate(emp.id, date, input);
      if (!block.blocked && entry?.status === "WORKING") continue;

      const empAssigns = input.assignments.filter((a) => a.employeeId === emp.id);
      const impactedBrands = new Set<number>();
      for (const a of empAssigns) {
        const bStatus = brandDayStatus.get(a.brandId);
        if (bStatus && bStatus.understaffedProcesses.includes(a.processId)) {
          impactedBrands.add(a.brandId);
        }
      }
      if (impactedBrands.size >= 2) {
        const brandNames = Array.from(impactedBrands)
          .map((id) => brandMap.get(id)?.name ?? `Brand ${id}`)
          .join(", ");
        conflicts.push({
          severity: "CRITICAL",
          category: "MULTI_BRAND_GAP",
          date,
          employeeId: emp.id,
          brandId: null,
          processId: null,
          explanation: `${emp.name}'s absence on ${date} creates simultaneous coverage gaps across ${impactedBrands.size} brands: ${brandNames}.`,
          suggestedResolution: `Distribute backup coverage across ${brandNames} using pod floaters or split assignments.`,
          recommendedBackups: [],
        });
      }
    }

    dailyCoverage.push({
      date,
      required: dayRequired,
      covered: dayCovered,
      percent:
        dayRequired > 0 ? Math.round((dayCovered / dayRequired) * 1000) / 10 : 100,
    });
  }

  // Deduplicate identical brand/date BRAND_NO_COVERAGE noise if brand has multiple processes, keeping per-process clarity
  const coveragePercent =
    totalRequiredSlots > 0
      ? Math.round((totalCoveredSlots / totalRequiredSlots) * 1000) / 10
      : 100;

  const criticalConflicts = conflicts.filter(
    (c) => c.severity === "CRITICAL"
  ).length;
  const warningConflicts = conflicts.filter(
    (c) => c.severity === "WARNING"
  ).length;

  // Soft Score (0 - 100)
  let softScore = coveragePercent;
  const prefViolations = conflicts.filter(
    (c) => c.category === "PREFERENCE_VIOLATION"
  ).length;
  softScore = Math.max(
    0,
    Math.min(100, Math.round((softScore - prefViolations * 0.5) * 10) / 10)
  );

  return {
    conflicts,
    coverage: {
      totalRequiredSlots,
      totalCoveredSlots,
      coveragePercent,
      dailyCoverage,
    },
    softScore,
    criticalConflicts,
    warningConflicts,
    isValid: criticalConflicts === 0,
  };
}
