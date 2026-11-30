import type { AllocationSlot, ShiftWindow } from "@/db/schema";
import {
  areAllocationsCompatible,
  buildHolidaySet,
  getDatesInMonth,
  getDayOfWeek,
  getRequiredStaffForDate,
  groupDatesIntoWeeks,
  isRuleOperatingOnDate,
  isShiftPreferred,
} from "./calendar";
import { validateRoster } from "./conflicts";
import { isEmployeeBlockedOnDate } from "./recommendations";
import type {
  DemandSlot,
  EmployeeInput,
  GeneratedRosterEntry,
  SchedulingInput,
  SchedulingResult,
} from "./types";

function getAssignedWorkingStreak(
  empId: number,
  date: string,
  dates: string[],
  entryMap: Map<string, GeneratedRosterEntry>
): number {
  const idx = dates.indexOf(date);
  if (idx === -1) return 1;
  let streak = 1;
  for (let i = idx - 1; i >= 0; i--) {
    const e = entryMap.get(`${empId}:${dates[i]}`);
    if (e && e.status === "WORKING" && e.assignedAllocations.length > 0) {
      streak++;
    } else {
      break;
    }
  }
  for (let i = idx + 1; i < dates.length; i++) {
    const e = entryMap.get(`${empId}:${dates[i]}`);
    if (e && e.status === "WORKING" && e.assignedAllocations.length > 0) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

function scoreOffDayCandidate(
  emp: EmployeeInput,
  date: string,
  weekIdx: number,
  dates: string[],
  input: SchedulingInput,
  entryMap: Map<string, GeneratedRosterEntry>,
  brandMap: Map<number, SchedulingInput["brands"][number]>,
  holidayMap: ReturnType<typeof buildHolidaySet>,
  preferredDays: Set<number>,
  fixedDays: Set<number>
): number {
  const dow = getDayOfWeek(date);
  const empAssigns = input.assignments.filter((a) => a.employeeId === emp.id);
  let score = 0;

  const primaryAssigns = empAssigns.filter(
    (a) => a.assignmentRole === "PRIMARY" || a.assignmentRole === "SHARED"
  );
  const operatingPrimary = primaryAssigns.filter((a) => {
    const rule = input.brandProcessRules.find(
      (r) => r.brandId === a.brandId && r.processId === a.processId
    );
    const brand = brandMap.get(a.brandId);
    return rule && brand && isRuleOperatingOnDate(rule, brand, date, holidayMap);
  });

  if (primaryAssigns.length > 0 && operatingPrimary.length === 0) {
    score += 600;
  } else if (operatingPrimary.length > 0) {
    let allCoverable = true;
    for (const pa of operatingPrimary) {
      const rule = input.brandProcessRules.find(
        (r) => r.brandId === pa.brandId && r.processId === pa.processId
      );
      const brand = brandMap.get(pa.brandId);
      const required =
        rule && brand
          ? getRequiredStaffForDate(rule, input.coverageRequirements, date)
          : 1;

      // Count other assigned employees who are STILL WORKING (not off/blocked) on `date`
      const availableOthers = input.assignments.filter((other) => {
        if (other.employeeId === emp.id) return false;
        if (other.brandId !== pa.brandId || other.processId !== pa.processId)
          return false;
        const otherEmp = input.employees.find(
          (ae) => ae.id === other.employeeId && ae.isActive
        );
        if (!otherEmp) return false;
        const blocked = isEmployeeBlockedOnDate(otherEmp.id, date, input);
        if (blocked.blocked) return false;
        const otherEntry = entryMap.get(`${otherEmp.id}:${date}`);
        return !otherEntry || otherEntry.status === "WORKING";
      }).length;

      if (availableOthers < required) {
        allCoverable = false;
        break;
      }
    }

    if (allCoverable) {
      score += 200;
    } else {
      // Strongly avoid placing an off-day when no backup is available on that day
      score -= 400;
    }
  } else {
    // Pure floater/backup: check if any brand they back up ALREADY has someone off on `date`
    const backupAssigns = empAssigns.filter((a) => a.assignmentRole === "BACKUP");
    let neededForBackup = false;
    for (const ba of backupAssigns) {
      const rule = input.brandProcessRules.find(
        (r) => r.brandId === ba.brandId && r.processId === ba.processId
      );
      const brand = brandMap.get(ba.brandId);
      if (!rule || !brand || !isRuleOperatingOnDate(rule, brand, date, holidayMap)) {
        continue;
      }
      const required = getRequiredStaffForDate(
        rule,
        input.coverageRequirements,
        date
      );
      const activeNonOffAssigned = input.assignments.filter((other) => {
        if (other.employeeId === emp.id) return false;
        if (other.brandId !== ba.brandId || other.processId !== ba.processId)
          return false;
        const otherEmp = input.employees.find(
          (ae) => ae.id === other.employeeId && ae.isActive
        );
        if (!otherEmp) return false;
        if (isEmployeeBlockedOnDate(otherEmp.id, date, input).blocked)
          return false;
        const otherEntry = entryMap.get(`${otherEmp.id}:${date}`);
        return !otherEntry || otherEntry.status === "WORKING";
      }).length;

      if (activeNonOffAssigned < required) {
        neededForBackup = true;
        break;
      }
    }

    if (neededForBackup) {
      score -= 450;
    } else {
      score += 120;
      if ((emp.id + weekIdx) % 7 === dow) score += 20;
    }
  }

  if (fixedDays.has(dow)) score += 120;
  if (preferredDays.has(dow)) score += 70;
  if (dow === 0) score += 10;

  // Prefer placing off-day after >= 4 consecutive working days to prevent 7-day streaks
  const idx = dates.indexOf(date);
  let prevWorking = 0;
  for (let i = idx - 1; i >= 0; i--) {
    const prev = entryMap.get(`${emp.id}:${dates[i]}`);
    if (prev?.status === "WORKING") prevWorking++;
    else break;
  }
  if (prevWorking >= 4 && prevWorking <= 6) score += 45;

  return score;
}

export function generateMonthlyRoster(input: SchedulingInput): SchedulingResult {
  const dates = getDatesInMonth(input.year, input.month);
  const weeks = groupDatesIntoWeeks(dates);
  const holidayMap = buildHolidaySet(input.holidays);

  const activeEmployees = input.employees.filter((e) => e.isActive);
  const brandMap = new Map(input.brands.map((b) => [b.id, b]));
  const procMap = new Map(input.processes.map((p) => [p.id, p]));

  const entryMap = new Map<string, GeneratedRosterEntry>();
  const workingDaysCount = new Map<number, number>();

  // Phase 1: Initialize hard unavailability, approved leaves, comp-offs, and closed holidays
  for (const emp of activeEmployees) {
    workingDaysCount.set(emp.id, 0);
    for (const date of dates) {
      const avail = input.availability.find(
        (a) => a.employeeId === emp.id && a.date === date
      );
      if (avail && avail.status === "UNAVAILABLE") {
        entryMap.set(`${emp.id}:${date}`, {
          employeeId: emp.id,
          date,
          status: "UNAVAILABLE",
          brandId: null,
          processId: null,
          assignedAllocations: [],
          isManualOverride: false,
          overrideReason: "",
          notes: avail.reason || "Marked unavailable",
        });
        continue;
      }

      const leave = input.leaves.find(
        (l) =>
          l.employeeId === emp.id &&
          l.status === "APPROVED" &&
          l.startDate <= date &&
          l.endDate >= date
      );
      if (leave) {
        entryMap.set(`${emp.id}:${date}`, {
          employeeId: emp.id,
          date,
          status: "LEAVE",
          brandId: null,
          processId: null,
          assignedAllocations: [],
          isManualOverride: false,
          overrideReason: "",
          notes: `${leave.leaveType} Leave`,
        });
        continue;
      }

      const compOff = input.compOffs.find(
        (c) =>
          c.employeeId === emp.id &&
          (c.status === "APPROVED" || c.status === "USED") &&
          c.compOffDate === date
      );
      if (compOff) {
        entryMap.set(`${emp.id}:${date}`, {
          employeeId: emp.id,
          date,
          status: "COMP_OFF",
          brandId: null,
          processId: null,
          assignedAllocations: [],
          isManualOverride: false,
          overrideReason: "",
          notes: `Comp-Off (earned ${compOff.earnedDate})`,
        });
        continue;
      }

      const isHoliday = holidayMap.has(date);
      const primarySharedAssigns = input.assignments.filter(
        (a) =>
          a.employeeId === emp.id &&
          (a.assignmentRole === "PRIMARY" || a.assignmentRole === "SHARED")
      );
      const hasAnyOperatingRuleOnDate = primarySharedAssigns.some((a) => {
        const rule = input.brandProcessRules.find(
          (r) => r.brandId === a.brandId && r.processId === a.processId
        );
        const brand = brandMap.get(a.brandId);
        return rule && brand && isRuleOperatingOnDate(rule, brand, date, holidayMap);
      });

      if (
        isHoliday &&
        primarySharedAssigns.length > 0 &&
        !hasAnyOperatingRuleOnDate
      ) {
        const h = holidayMap.get(date)!;
        entryMap.set(`${emp.id}:${date}`, {
          employeeId: emp.id,
          date,
          status: "HOLIDAY",
          brandId: null,
          processId: null,
          assignedAllocations: [],
          isManualOverride: false,
          overrideReason: "",
          notes: h.name,
        });
        continue;
      }

      entryMap.set(`${emp.id}:${date}`, {
        employeeId: emp.id,
        date,
        status: "WORKING",
        brandId: null,
        processId: null,
        assignedAllocations: [],
        isManualOverride: false,
        overrideReason: "",
        notes: "",
      });
    }
  }

  // Phase 2: Pre-compute daily demands
  const demandsByDate = new Map<string, DemandSlot[]>();
  for (const date of dates) {
    const dayDemands: DemandSlot[] = [];
    for (const rule of input.brandProcessRules) {
      const brand = brandMap.get(rule.brandId);
      if (!brand || !isRuleOperatingOnDate(rule, brand, date, holidayMap)) continue;
      const requiredStaff = getRequiredStaffForDate(
        rule,
        input.coverageRequirements,
        date
      );
      if (requiredStaff <= 0) continue;
      dayDemands.push({
        date,
        brandId: rule.brandId,
        processId: rule.processId,
        ruleId: rule.id,
        shiftWindow: rule.shiftWindow,
        requiredStaff,
      });
    }
    demandsByDate.set(date, dayDemands);
  }

  // Phase 3: Staggered Weekly-Off Allocation (Primary owners first, then Shared, then Backup floaters!)
  const sortedEmpsForOffs = [...activeEmployees].sort((a, b) => {
    const isBackupA = input.assignments
      .filter((x) => x.employeeId === a.id)
      .every((x) => x.assignmentRole === "BACKUP");
    const isBackupB = input.assignments
      .filter((x) => x.employeeId === b.id)
      .every((x) => x.assignmentRole === "BACKUP");
    if (isBackupA !== isBackupB) return isBackupA ? 1 : -1;
    return a.id - b.id;
  });

  for (const emp of sortedEmpsForOffs) {
    const preferredDays = new Set<number>(emp.preferredWeeklyOffDays ?? [0]);
    const fixedDays = new Set<number>();
    for (const wo of input.weeklyOffs) {
      if (wo.employeeId === emp.id) {
        if (wo.isFixed) fixedDays.add(wo.dayOfWeek);
        if (wo.isPreferred) preferredDays.add(wo.dayOfWeek);
      }
    }

    // Dedicated primary/shared staff whose brands are all closed on a day (e.g. Sundays)
    // and who have no backup duties take their weekly off on those closed days.
    const empAssigns = input.assignments.filter((a) => a.employeeId === emp.id);
    const hasPrimaryShared = empAssigns.some(
      (a) => a.assignmentRole === "PRIMARY" || a.assignmentRole === "SHARED"
    );
    const hasBackup = empAssigns.some((a) => a.assignmentRole === "BACKUP");
    if (hasPrimaryShared && !hasBackup) {
      for (const date of dates) {
        const entry = entryMap.get(`${emp.id}:${date}`)!;
        if (entry.status !== "WORKING") continue;
        const anyOperating = empAssigns.some((a) => {
          const rule = input.brandProcessRules.find(
            (r) => r.brandId === a.brandId && r.processId === a.processId
          );
          const brand = brandMap.get(a.brandId);
          return rule && brand && isRuleOperatingOnDate(rule, brand, date, holidayMap);
        });
        if (!anyOperating) {
          entry.status = "WEEKLY_OFF";
          entry.notes = "Weekly Off (Brand Closed)";
        }
      }
    }

    for (let wIdx = 0; wIdx < weeks.length; wIdx++) {
      const weekDates = weeks[wIdx];
      const existingOffs = weekDates.filter((d) => {
        const e = entryMap.get(`${emp.id}:${d}`);
        return e && e.status !== "WORKING";
      }).length;

      const targetOffs =
        weekDates.length === 7
          ? emp.weeklyOffCount
          : weekDates.length >= 5
            ? Math.min(1, emp.weeklyOffCount)
            : 0;

      const neededOffs = Math.max(0, targetOffs - existingOffs);
      if (neededOffs === 0) continue;

      const candidateDays = weekDates.filter((d) => {
        const e = entryMap.get(`${emp.id}:${d}`);
        return e && e.status === "WORKING";
      });

      const scoredDays = candidateDays.map((date) => ({
        date,
        score: scoreOffDayCandidate(
          emp,
          date,
          wIdx,
          dates,
          input,
          entryMap,
          brandMap,
          holidayMap,
          preferredDays,
          fixedDays
        ),
      }));

      scoredDays.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));

      for (let k = 0; k < Math.min(neededOffs, scoredDays.length); k++) {
        const chosenDate = scoredDays[k].date;
        const entry = entryMap.get(`${emp.id}:${chosenDate}`)!;
        entry.status = "WEEKLY_OFF";
        entry.notes = preferredDays.has(getDayOfWeek(chosenDate))
          ? "Weekly Off (Preferred)"
          : "Weekly Off";
      }
    }

    // Phase 3B: Sliding-window consecutive-day guard (prevents > maxConsecutiveDays across week boundaries or partial weeks)
    let safety = 0;
    while (safety < 10) {
      safety++;
      let streak = 0;
      let violationEndIdx = -1;
      for (let i = 0; i < dates.length; i++) {
        const e = entryMap.get(`${emp.id}:${dates[i]}`)!;
        if (e.status === "WORKING") {
          streak++;
          if (streak > emp.maxConsecutiveDays) {
            violationEndIdx = i;
            break;
          }
        } else {
          streak = 0;
        }
      }
      if (violationEndIdx === -1) break;

      const windowStart = Math.max(0, violationEndIdx - emp.maxConsecutiveDays + 1);
      const windowDates = dates.slice(windowStart, violationEndIdx + 1);
      const scoredWindow = windowDates.map((date) => ({
        date,
        score: scoreOffDayCandidate(
          emp,
          date,
          0,
          dates,
          input,
          entryMap,
          brandMap,
          holidayMap,
          preferredDays,
          fixedDays
        ),
      }));
      scoredWindow.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
      const bestOff = scoredWindow[0].date;
      const entry = entryMap.get(`${emp.id}:${bestOff}`)!;
      entry.status = "WEEKLY_OFF";
      entry.notes = "Weekly Off (Consecutive Limit)";
    }
  }

  // Phase 4: Demand-Driven Assignment with MRV Ordering & Soft-Constraint Scoring
  for (const date of dates) {
    const dayDemands = demandsByDate.get(date) ?? [];

    const getEligibleCandidates = (demand: DemandSlot): EmployeeInput[] => {
      const assigned = input.assignments.filter(
        (a) => a.brandId === demand.brandId && a.processId === demand.processId
      );
      const candidates: EmployeeInput[] = [];

      for (const a of assigned) {
        const emp = activeEmployees.find((e) => e.id === a.employeeId);
        if (!emp) continue;
        const entry = entryMap.get(`${emp.id}:${date}`);
        if (!entry || entry.status !== "WORKING") continue;
        const blocked = isEmployeeBlockedOnDate(emp.id, date, input);
        if (blocked.blocked) continue;

        if (
          entry.assignedAllocations.some(
            (s) => s.brandId === demand.brandId && s.processId === demand.processId
          )
        ) {
          continue;
        }

        const compat = areAllocationsCompatible(entry.assignedAllocations, {
          brandId: demand.brandId,
          processId: demand.processId,
          shiftWindow: demand.shiftWindow,
        });
        if (!compat.compatible) continue;

        const streak = getAssignedWorkingStreak(emp.id, date, dates, entryMap);
        if (streak > emp.maxConsecutiveDays) continue;

        candidates.push(emp);
      }
      return candidates;
    };

    const sortedDemands = [...dayDemands].sort((a, b) => {
      const countA = getEligibleCandidates(a).length;
      const countB = getEligibleCandidates(b).length;
      if (countA !== countB) return countA - countB;
      const pA = procMap.get(a.processId)?.priority ?? 99;
      const pB = procMap.get(b.processId)?.priority ?? 99;
      if (pA !== pB) return pA - pB;
      return a.brandId - b.brandId || a.processId - b.processId;
    });

    for (const demand of sortedDemands) {
      let currentCovered = 0;
      for (const emp of activeEmployees) {
        const entry = entryMap.get(`${emp.id}:${date}`);
        if (
          entry?.status === "WORKING" &&
          entry.assignedAllocations.some(
            (s) => s.brandId === demand.brandId && s.processId === demand.processId
          )
        ) {
          currentCovered++;
        }
      }

      while (currentCovered < demand.requiredStaff) {
        const candidates = getEligibleCandidates(demand);
        if (candidates.length === 0) break;

        const scored = candidates.map((emp) => {
          const assign = input.assignments.find(
            (a) =>
              a.employeeId === emp.id &&
              a.brandId === demand.brandId &&
              a.processId === demand.processId
          )!;
          const entry = entryMap.get(`${emp.id}:${date}`)!;
          let score = 0;

          if (assign.assignmentRole === "PRIMARY") score += 100;
          else if (assign.assignmentRole === "SHARED") score += 75;
          else score += 35;

          if (assign.isPrimaryBrandOwner) score += 25;

          if (entry.assignedAllocations.some((s) => s.brandId === demand.brandId)) {
            score += 60;
          }

          if (isShiftPreferred(emp.shiftPreference, demand.shiftWindow)) {
            score += 20;
          }

          const daysWorked = workingDaysCount.get(emp.id) ?? 0;
          score -= daysWorked * 2;

          const streak = getAssignedWorkingStreak(emp.id, date, dates, entryMap);
          if (streak >= emp.maxConsecutiveDays) score -= 18;

          const distinctBrands = new Set(
            entry.assignedAllocations.map((s) => s.brandId)
          ).size;
          score -= distinctBrands * 10;

          return { emp, score };
        });

        scored.sort((a, b) => b.score - a.score || a.emp.id - b.emp.id);
        const chosen = scored[0].emp;
        const entry = entryMap.get(`${chosen.id}:${date}`)!;
        const slot: AllocationSlot = {
          brandId: demand.brandId,
          processId: demand.processId,
          shiftWindow: demand.shiftWindow as ShiftWindow,
        };
        entry.assignedAllocations.push(slot);
        if (entry.brandId === null) entry.brandId = demand.brandId;
        if (entry.processId === null) entry.processId = demand.processId;
        if (entry.assignedAllocations.length === 1) {
          workingDaysCount.set(
            chosen.id,
            (workingDaysCount.get(chosen.id) ?? 0) + 1
          );
        }
        currentCovered++;
      }
    }
  }

  // Phase 5: Annotate standby days
  for (const emp of activeEmployees) {
    for (const date of dates) {
      const entry = entryMap.get(`${emp.id}:${date}`)!;
      if (
        entry.status === "WORKING" &&
        entry.assignedAllocations.length === 0 &&
        !entry.notes
      ) {
        entry.notes = "Standby / Cross-Brand Support";
      }
    }
  }

  const entries = Array.from(entryMap.values()).sort(
    (a, b) => a.employeeId - b.employeeId || a.date.localeCompare(b.date)
  );

  // Phase 6: Independent full validation & conflict detection
  const validation = validateRoster(input, entries);

  return {
    month: input.month,
    year: input.year,
    entries,
    conflicts: validation.conflicts,
    coverage: validation.coverage,
    softScore: validation.softScore,
    isValid: validation.isValid,
    criticalConflicts: validation.criticalConflicts,
    warningConflicts: validation.warningConflicts,
  };
}
