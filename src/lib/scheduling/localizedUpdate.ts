import type { AllocationSlot, RosterEntryStatus, ShiftWindow } from "@/db/schema";
import {
  areAllocationsCompatible,
  buildHolidaySet,
  getDatesInMonth,
  getRequiredStaffForDate,
  isRuleOperatingOnDate,
} from "./calendar";
import { validateRoster, type ValidationOutput } from "./conflicts";
import { isEmployeeBlockedOnDate } from "./recommendations";
import type { GeneratedRosterEntry, SchedulingInput } from "./types";

export interface EntryDiff {
  employeeId: number;
  date: string;
  beforeStatus: RosterEntryStatus | null;
  afterStatus: RosterEntryStatus;
  beforeAllocations: AllocationSlot[];
  afterAllocations: AllocationSlot[];
}

export interface LocalizedUpdateResult {
  entries: GeneratedRosterEntry[];
  validation: ValidationOutput;
  diffs: EntryDiff[];
  beforeCoveragePercent: number;
  afterCoveragePercent: number;
  beforeCriticalConflicts: number;
  afterCriticalConflicts: number;
}

function cloneEntries(entries: GeneratedRosterEntry[]): GeneratedRosterEntry[] {
  return entries.map((e) => ({
    ...e,
    assignedAllocations: e.assignedAllocations.map((s) => ({ ...s })),
  }));
}

function computeDiffs(
  before: GeneratedRosterEntry[],
  after: GeneratedRosterEntry[]
): EntryDiff[] {
  const beforeMap = new Map(before.map((e) => [`${e.employeeId}:${e.date}`, e]));
  const diffs: EntryDiff[] = [];

  for (const a of after) {
    const b = beforeMap.get(`${a.employeeId}:${a.date}`);
    const bAlloc = b?.assignedAllocations ?? [];
    const aAlloc = a.assignedAllocations ?? [];
    const allocChanged =
      JSON.stringify(bAlloc) !== JSON.stringify(aAlloc);
    if (!b || b.status !== a.status || allocChanged) {
      diffs.push({
        employeeId: a.employeeId,
        date: a.date,
        beforeStatus: b?.status ?? null,
        afterStatus: a.status,
        beforeAllocations: bAlloc,
        afterAllocations: aAlloc,
      });
    }
  }
  return diffs;
}

export function applyManualScheduleChange(
  input: SchedulingInput,
  currentEntries: GeneratedRosterEntry[],
  change: {
    employeeId: number;
    date: string;
    status: RosterEntryStatus;
    assignedAllocations?: AllocationSlot[];
    reason?: string;
  }
): LocalizedUpdateResult {
  const beforeValidation = validateRoster(input, currentEntries);
  const nextEntries = cloneEntries(currentEntries);

  let target = nextEntries.find(
    (e) => e.employeeId === change.employeeId && e.date === change.date
  );
  if (!target) {
    target = {
      employeeId: change.employeeId,
      date: change.date,
      status: change.status,
      brandId: null,
      processId: null,
      assignedAllocations: [],
      isManualOverride: true,
      overrideReason: change.reason || "Manual schedule update",
      notes: change.reason || "Manual schedule update",
    };
    nextEntries.push(target);
  }

  target.status = change.status;
  target.isManualOverride = true;
  target.overrideReason = change.reason || "Manual schedule update";

  if (change.status !== "WORKING") {
    target.assignedAllocations = [];
    target.brandId = null;
    target.processId = null;
    target.notes = change.reason || change.status;
  } else if (change.assignedAllocations) {
    target.assignedAllocations = change.assignedAllocations;
    target.brandId = change.assignedAllocations[0]?.brandId ?? null;
    target.processId = change.assignedAllocations[0]?.processId ?? null;
    target.notes = change.reason || "Manual shift assignment";
  }

  const afterValidation = validateRoster(input, nextEntries);
  return {
    entries: nextEntries,
    validation: afterValidation,
    diffs: computeDiffs(currentEntries, nextEntries),
    beforeCoveragePercent: beforeValidation.coverage.coveragePercent,
    afterCoveragePercent: afterValidation.coverage.coveragePercent,
    beforeCriticalConflicts: beforeValidation.criticalConflicts,
    afterCriticalConflicts: afterValidation.criticalConflicts,
  };
}

export function assignBackupToGap(
  input: SchedulingInput,
  currentEntries: GeneratedRosterEntry[],
  params: {
    backupEmployeeId: number;
    date: string;
    brandId: number;
    processId: number;
    shiftWindow?: ShiftWindow;
    reason?: string;
  }
): LocalizedUpdateResult {
  const beforeValidation = validateRoster(input, currentEntries);
  const nextEntries = cloneEntries(currentEntries);

  const rule = input.brandProcessRules.find(
    (r) => r.brandId === params.brandId && r.processId === params.processId
  );
  const shiftWindow = params.shiftWindow || rule?.shiftWindow || "GENERAL";

  let target = nextEntries.find(
    (e) => e.employeeId === params.backupEmployeeId && e.date === params.date
  );
  if (!target) {
    target = {
      employeeId: params.backupEmployeeId,
      date: params.date,
      status: "WORKING",
      brandId: params.brandId,
      processId: params.processId,
      assignedAllocations: [],
      isManualOverride: true,
      overrideReason: params.reason || "Backup reassignment",
      notes: params.reason || "Backup coverage",
    };
    nextEntries.push(target);
  }

  target.status = "WORKING";
  target.isManualOverride = true;
  target.overrideReason = params.reason || "Backup reassignment";
  target.notes = params.reason || "Assigned as backup coverage";

  const exists = target.assignedAllocations.some(
    (s) => s.brandId === params.brandId && s.processId === params.processId
  );
  if (!exists) {
    target.assignedAllocations.push({
      brandId: params.brandId,
      processId: params.processId,
      shiftWindow,
    });
  }
  if (target.brandId === null) target.brandId = params.brandId;
  if (target.processId === null) target.processId = params.processId;

  const afterValidation = validateRoster(input, nextEntries);
  return {
    entries: nextEntries,
    validation: afterValidation,
    diffs: computeDiffs(currentEntries, nextEntries),
    beforeCoveragePercent: beforeValidation.coverage.coveragePercent,
    afterCoveragePercent: afterValidation.coverage.coveragePercent,
    beforeCriticalConflicts: beforeValidation.criticalConflicts,
    afterCriticalConflicts: afterValidation.criticalConflicts,
  };
}

/**
 * Regenerates ONLY affected dates/slots without disturbing unaffected employees or manual overrides.
 */
export function regenerateAffectedDates(
  input: SchedulingInput,
  currentEntries: GeneratedRosterEntry[],
  affectedDates?: string[]
): LocalizedUpdateResult {
  const beforeValidation = validateRoster(input, currentEntries);
  const nextEntries = cloneEntries(currentEntries);
  const holidayMap = buildHolidaySet(input.holidays);
  const brandMap = new Map(input.brands.map((b) => [b.id, b]));
  const activeEmployees = input.employees.filter((e) => e.isActive);

  const datesToProcess =
    affectedDates && affectedDates.length > 0
      ? affectedDates
      : getDatesInMonth(input.year, input.month);

  const entryMap = new Map<string, GeneratedRosterEntry>();
  for (const e of nextEntries) {
    entryMap.set(`${e.employeeId}:${e.date}`, e);
  }

  // Step 1: Sync hard unavailability / leaves / comp-offs on affected dates
  for (const date of datesToProcess) {
    for (const emp of activeEmployees) {
      const entry = entryMap.get(`${emp.id}:${date}`);
      if (!entry) continue;

      const avail = input.availability.find(
        (a) => a.employeeId === emp.id && a.date === date
      );
      if (avail && avail.status === "UNAVAILABLE") {
        entry.status = "UNAVAILABLE";
        entry.assignedAllocations = [];
        entry.brandId = null;
        entry.processId = null;
        entry.notes = avail.reason || "Marked unavailable";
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
        entry.status = "LEAVE";
        entry.assignedAllocations = [];
        entry.brandId = null;
        entry.processId = null;
        entry.notes = `${leave.leaveType} Leave`;
        continue;
      }

      const compOff = input.compOffs.find(
        (c) =>
          c.employeeId === emp.id &&
          (c.status === "APPROVED" || c.status === "USED") &&
          c.compOffDate === date
      );
      if (compOff) {
        entry.status = "COMP_OFF";
        entry.assignedAllocations = [];
        entry.brandId = null;
        entry.processId = null;
        entry.notes = `Comp-Off`;
        continue;
      }

      // If employee was previously UNAVAILABLE/LEAVE and is now available again, restore to WORKING standby
      if (
        !entry.isManualOverride &&
        (entry.status === "UNAVAILABLE" || entry.status === "LEAVE")
      ) {
        entry.status = "WORKING";
        entry.notes = "Restored availability";
      }
    }
  }

  // Step 2: Fill uncovered demand slots on affected dates using eligible assigned or standby staff
  for (const date of datesToProcess) {
    for (const rule of input.brandProcessRules) {
      const brand = brandMap.get(rule.brandId);
      if (!brand || !isRuleOperatingOnDate(rule, brand, date, holidayMap)) continue;
      const required = getRequiredStaffForDate(
        rule,
        input.coverageRequirements,
        date
      );
      if (required <= 0) continue;

      let covered = 0;
      for (const emp of activeEmployees) {
        const entry = entryMap.get(`${emp.id}:${date}`);
        if (
          entry?.status === "WORKING" &&
          entry.assignedAllocations.some(
            (s) => s.brandId === rule.brandId && s.processId === rule.processId
          )
        ) {
          covered++;
        }
      }

      while (covered < required) {
        // Find eligible assigned employees who are WORKING (standby or compatible) on `date`
        const eligible = activeEmployees.filter((emp) => {
          const entry = entryMap.get(`${emp.id}:${date}`);
          if (!entry || entry.status !== "WORKING") return false;
          if (isEmployeeBlockedOnDate(emp.id, date, input).blocked) return false;
          const isAssigned = input.assignments.some(
            (a) =>
              a.employeeId === emp.id &&
              a.brandId === rule.brandId &&
              a.processId === rule.processId
          );
          if (!isAssigned) return false;
          if (
            entry.assignedAllocations.some(
              (s) => s.brandId === rule.brandId && s.processId === rule.processId
            )
          ) {
            return false;
          }
          return areAllocationsCompatible(entry.assignedAllocations, {
            brandId: rule.brandId,
            processId: rule.processId,
            shiftWindow: rule.shiftWindow,
          }).compatible;
        });

        if (eligible.length === 0) break;

        eligible.sort((a, b) => {
          const rA =
            input.assignments.find(
              (x) =>
                x.employeeId === a.id &&
                x.brandId === rule.brandId &&
                x.processId === rule.processId
            )?.assignmentRole === "PRIMARY"
              ? 0
              : 1;
          const rB =
            input.assignments.find(
              (x) =>
                x.employeeId === b.id &&
                x.brandId === rule.brandId &&
                x.processId === rule.processId
            )?.assignmentRole === "PRIMARY"
              ? 0
              : 1;
          if (rA !== rB) return rA - rB;
          const loadA =
            entryMap.get(`${a.id}:${date}`)?.assignedAllocations.length ?? 0;
          const loadB =
            entryMap.get(`${b.id}:${date}`)?.assignedAllocations.length ?? 0;
          return loadA - loadB || a.id - b.id;
        });

        const chosen = eligible[0];
        const entry = entryMap.get(`${chosen.id}:${date}`)!;
        entry.assignedAllocations.push({
          brandId: rule.brandId,
          processId: rule.processId,
          shiftWindow: rule.shiftWindow,
        });
        if (entry.brandId === null) entry.brandId = rule.brandId;
        if (entry.processId === null) entry.processId = rule.processId;
        covered++;
      }
    }
  }

  const afterValidation = validateRoster(input, nextEntries);
  return {
    entries: nextEntries,
    validation: afterValidation,
    diffs: computeDiffs(currentEntries, nextEntries),
    beforeCoveragePercent: beforeValidation.coverage.coveragePercent,
    afterCoveragePercent: afterValidation.coverage.coveragePercent,
    beforeCriticalConflicts: beforeValidation.criticalConflicts,
    afterCriticalConflicts: afterValidation.criticalConflicts,
  };
}
