import { describe, it, expect } from "vitest";
import { generateMonthlyRoster } from "../engine";
import {
  applyManualScheduleChange,
  assignBackupToGap,
  regenerateAffectedDates,
} from "../localizedUpdate";
import { getDatesInMonth, getDayOfWeek } from "../calendar";
import type { SchedulingInput } from "../types";
import { createInMemoryTestDb } from "@/db";
import { seedDatabase } from "@/db/seed";
import {
  generateAndSaveRoster,
  publishRosterInDb,
  applyManualChangeInDb,
  assignBackupInDb,
} from "@/lib/services/rosterService";

function makeBaseInput(overrides: Partial<SchedulingInput> = {}): SchedulingInput {
  return {
    month: 12,
    year: 2026,
    pods: [{ id: 1, code: "POD-1", name: "Pod Alpha" }],
    employees: [
      {
        id: 1,
        employeeCode: "E-1",
        name: "Neha Verma",
        email: "neha@test.io",
        role: "Dedicated Specialist",
        podId: 1,
        weeklyOffCount: 1,
        maxConsecutiveDays: 6,
        preferredWeeklyOffDays: [0],
        shiftPreference: "GENERAL",
        isActive: true,
      },
    ],
    brands: [
      {
        id: 1,
        code: "KAYA",
        name: "Kaya Botanicals",
        tier: "GROWTH",
        operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        customOperatingDays: [1, 2, 3, 4, 5, 6],
        isActive: true,
      },
    ],
    processes: [
      {
        id: 1,
        code: "CS",
        name: "Customer Support",
        defaultCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        defaultMinStaff: 1,
        priority: 1,
      },
      {
        id: 2,
        code: "ACC",
        name: "Abandoned Cart Conversions",
        defaultCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        defaultMinStaff: 1,
        priority: 2,
      },
    ],
    brandProcessRules: [
      {
        id: 1,
        brandId: 1,
        processId: 1,
        operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        customOperatingDays: [1, 2, 3, 4, 5, 6],
        minStaffRequired: 1,
        daySpecificMinStaff: {},
        shiftWindow: "GENERAL",
        isActive: true,
      },
      {
        id: 2,
        brandId: 1,
        processId: 2,
        operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        customOperatingDays: [1, 2, 3, 4, 5, 6],
        minStaffRequired: 1,
        daySpecificMinStaff: {},
        shiftWindow: "GENERAL",
        isActive: true,
      },
    ],
    coverageRequirements: [],
    assignments: [
      {
        id: 1,
        employeeId: 1,
        brandId: 1,
        processId: 1,
        assignmentRole: "PRIMARY",
        allocationWeight: 100,
        isPrimaryBrandOwner: true,
      },
      {
        id: 2,
        employeeId: 1,
        brandId: 1,
        processId: 2,
        assignmentRole: "PRIMARY",
        allocationWeight: 100,
        isPrimaryBrandOwner: true,
      },
    ],
    availability: [],
    weeklyOffs: [{ employeeId: 1, dayOfWeek: 0, isPreferred: true, isFixed: false }],
    holidays: [{ date: "2026-12-25", name: "Christmas Day", isOptional: false }],
    leaves: [],
    compOffs: [],
    ...overrides,
  };
}

describe("Smart Roster Scheduling Engine", () => {
  it("1. Single-resource brand scheduling: one employee covers all processes of a brand", () => {
    const input = makeBaseInput();
    const res = generateMonthlyRoster(input);
    expect(res.isValid).toBe(true);
    expect(res.coverage.coveragePercent).toBe(100);
    expect(res.criticalConflicts).toBe(0);

    const wed = res.entries.find((e) => e.date === "2026-12-09")!;
    expect(wed.status).toBe("WORKING");
    expect(wed.assignedAllocations.length).toBe(2);
    expect(wed.assignedAllocations.map((s) => s.processId).sort()).toEqual([1, 2]);
  });

  it("2 & 3. Multiple-resource brand scheduling with separate process assignments", () => {
    const input = makeBaseInput({
      employees: [
        {
          id: 1,
          employeeCode: "E-1",
          name: "Aditya",
          email: "aditya@test.io",
          role: "CS",
          podId: 1,
          weeklyOffCount: 1,
          maxConsecutiveDays: 6,
          preferredWeeklyOffDays: [0],
          shiftPreference: "GENERAL",
          isActive: true,
        },
        {
          id: 2,
          employeeCode: "E-2",
          name: "Pooja",
          email: "pooja@test.io",
          role: "ACC",
          podId: 1,
          weeklyOffCount: 1,
          maxConsecutiveDays: 6,
          preferredWeeklyOffDays: [0],
          shiftPreference: "GENERAL",
          isActive: true,
        },
      ],
      assignments: [
        { id: 1, employeeId: 1, brandId: 1, processId: 1, assignmentRole: "PRIMARY", allocationWeight: 100, isPrimaryBrandOwner: false },
        { id: 2, employeeId: 2, brandId: 1, processId: 2, assignmentRole: "PRIMARY", allocationWeight: 100, isPrimaryBrandOwner: false },
      ],
    });
    const res = generateMonthlyRoster(input);
    expect(res.isValid).toBe(true);
    expect(res.coverage.coveragePercent).toBe(100);

    const adityaWed = res.entries.find((e) => e.employeeId === 1 && e.date === "2026-12-09")!;
    const poojaWed = res.entries.find((e) => e.employeeId === 2 && e.date === "2026-12-09")!;
    expect(adityaWed.assignedAllocations.map((s) => s.processId)).toEqual([1]);
    expect(poojaWed.assignedAllocations.map((s) => s.processId)).toEqual([2]);
  });

  it("4 & 10. Shared process assignments & minimum coverage >= 2", () => {
    const input = makeBaseInput({
      employees: [
        { id: 1, employeeCode: "E-1", name: "Ishita", email: "i@t.io", role: "CS", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [1], shiftPreference: "GENERAL", isActive: true },
        { id: 2, employeeCode: "E-2", name: "Pranav", email: "p@t.io", role: "CS", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [3], shiftPreference: "GENERAL", isActive: true },
        { id: 3, employeeCode: "E-3", name: "Divya", email: "d@t.io", role: "CS", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [5], shiftPreference: "GENERAL", isActive: true },
      ],
      brandProcessRules: [
        {
          id: 1,
          brandId: 1,
          processId: 1,
          operatingCalendarType: "365_DAYS",
          customOperatingDays: [0, 1, 2, 3, 4, 5, 6],
          minStaffRequired: 2,
          daySpecificMinStaff: {},
          shiftWindow: "GENERAL",
          isActive: true,
        },
      ],
      assignments: [
        { id: 1, employeeId: 1, brandId: 1, processId: 1, assignmentRole: "SHARED", allocationWeight: 50, isPrimaryBrandOwner: false },
        { id: 2, employeeId: 2, brandId: 1, processId: 1, assignmentRole: "SHARED", allocationWeight: 50, isPrimaryBrandOwner: false },
        { id: 3, employeeId: 3, brandId: 1, processId: 1, assignmentRole: "SHARED", allocationWeight: 50, isPrimaryBrandOwner: false },
      ],
      weeklyOffs: [],
    });
    const res = generateMonthlyRoster(input);
    expect(res.isValid).toBe(true);
    expect(res.coverage.coveragePercent).toBe(100);

    for (const date of getDatesInMonth(2026, 12)) {
      const workingCount = res.entries.filter(
        (e) =>
          e.date === date &&
          e.status === "WORKING" &&
          e.assignedAllocations.some((s) => s.brandId === 1 && s.processId === 1)
      ).length;
      expect(workingCount).toBeGreaterThanOrEqual(2);
    }
  });

  it("5. 365-day operations cover Sundays & public holidays when backup is present", () => {
    const input = makeBaseInput({
      employees: [
        { id: 1, employeeCode: "E-1", name: "Primary", email: "p@t.io", role: "Specialist", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [3], shiftPreference: "GENERAL", isActive: true },
        { id: 2, employeeCode: "E-2", name: "Floater", email: "f@t.io", role: "Floater", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [1], shiftPreference: "GENERAL", isActive: true },
      ],
      brandProcessRules: [
        {
          id: 1,
          brandId: 1,
          processId: 1,
          operatingCalendarType: "365_DAYS",
          customOperatingDays: [0, 1, 2, 3, 4, 5, 6],
          minStaffRequired: 1,
          daySpecificMinStaff: {},
          shiftWindow: "GENERAL",
          isActive: true,
        },
      ],
      assignments: [
        { id: 1, employeeId: 1, brandId: 1, processId: 1, assignmentRole: "PRIMARY", allocationWeight: 100, isPrimaryBrandOwner: true },
        { id: 2, employeeId: 2, brandId: 1, processId: 1, assignmentRole: "BACKUP", allocationWeight: 25, isPrimaryBrandOwner: false },
      ],
      weeklyOffs: [],
    });
    const res = generateMonthlyRoster(input);
    expect(res.isValid).toBe(true);
    expect(res.coverage.coveragePercent).toBe(100);

    // Christmas 2026-12-25 and Sunday 2026-12-13 must both be covered
    const christmasWorkers = res.entries.filter(
      (e) => e.date === "2026-12-25" && e.status === "WORKING" && e.assignedAllocations.length > 0
    );
    const sundayWorkers = res.entries.filter(
      (e) => e.date === "2026-12-13" && e.status === "WORKING" && e.assignedAllocations.length > 0
    );
    expect(christmasWorkers.length).toBe(1);
    expect(sundayWorkers.length).toBe(1);
  });

  it("6 & 7. Sunday-off operations and public holiday exclusions", () => {
    const input = makeBaseInput();
    const res = generateMonthlyRoster(input);

    // Sundays in Dec 2026: 6, 13, 20, 27
    for (const sun of ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"]) {
      expect(getDayOfWeek(sun)).toBe(0);
      const entry = res.entries.find((e) => e.date === sun)!;
      expect(entry.status).toBe("WEEKLY_OFF");
    }

    // Christmas 2026-12-25 must be HOLIDAY
    const xmas = res.entries.find((e) => e.date === "2026-12-25")!;
    expect(xmas.status).toBe("HOLIDAY");
    expect(xmas.assignedAllocations).toEqual([]);
  });

  it("8. Employee leave is respected and flags gap if uncovered", () => {
    const input = makeBaseInput({
      leaves: [
        {
          id: 1,
          employeeId: 1,
          startDate: "2026-12-16",
          endDate: "2026-12-16",
          leaveType: "CASUAL",
          status: "APPROVED",
        },
      ],
    });
    const res = generateMonthlyRoster(input);
    const leaveEntry = res.entries.find((e) => e.date === "2026-12-16")!;
    expect(leaveEntry.status).toBe("LEAVE");
    expect(res.isValid).toBe(false);
    expect(res.conflicts.some((c) => c.date === "2026-12-16" && c.severity === "CRITICAL")).toBe(true);
  });

  it("9. Approved comp-offs are respected and covered when backup exists", () => {
    const input = makeBaseInput({
      employees: [
        { id: 1, employeeCode: "E-1", name: "Primary", email: "p@t.io", role: "Specialist", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [0], shiftPreference: "GENERAL", isActive: true },
        { id: 2, employeeCode: "E-2", name: "Backup", email: "b@t.io", role: "Floater", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [0], shiftPreference: "GENERAL", isActive: true },
      ],
      brandProcessRules: [
        {
          id: 1,
          brandId: 1,
          processId: 1,
          operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
          customOperatingDays: [1, 2, 3, 4, 5, 6],
          minStaffRequired: 1,
          daySpecificMinStaff: {},
          shiftWindow: "GENERAL",
          isActive: true,
        },
      ],
      assignments: [
        { id: 1, employeeId: 1, brandId: 1, processId: 1, assignmentRole: "PRIMARY", allocationWeight: 100, isPrimaryBrandOwner: true },
        { id: 2, employeeId: 2, brandId: 1, processId: 1, assignmentRole: "BACKUP", allocationWeight: 25, isPrimaryBrandOwner: false },
      ],
      compOffs: [
        { id: 1, employeeId: 1, earnedDate: "2026-11-29", compOffDate: "2026-12-09", status: "APPROVED" },
      ],
    });
    const res = generateMonthlyRoster(input);
    expect(res.isValid).toBe(true);
    const emp1 = res.entries.find((e) => e.employeeId === 1 && e.date === "2026-12-09")!;
    const emp2 = res.entries.find((e) => e.employeeId === 2 && e.date === "2026-12-09")!;
    expect(emp1.status).toBe("COMP_OFF");
    expect(emp2.status).toBe("WORKING");
    expect(emp2.assignedAllocations.length).toBe(1);
  });

  it("11. Overlapping incompatible responsibilities (MORNING + EVENING) detected as CRITICAL", () => {
    const input = makeBaseInput({
      brandProcessRules: [
        { id: 1, brandId: 1, processId: 1, operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF", customOperatingDays: [1, 2, 3, 4, 5, 6], minStaffRequired: 1, daySpecificMinStaff: {}, shiftWindow: "MORNING", isActive: true },
        { id: 2, brandId: 1, processId: 2, operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF", customOperatingDays: [1, 2, 3, 4, 5, 6], minStaffRequired: 1, daySpecificMinStaff: {}, shiftWindow: "EVENING", isActive: true },
      ],
    });
    const res = generateMonthlyRoster(input);
    // Engine won't double-book MORNING + EVENING on employee 1, so process 2 stays uncovered -> conflict
    expect(res.isValid).toBe(false);

    // And if manually forced onto the same employee, validateRoster flags OVERLAPPING_RESPONSIBILITIES
    const forced = applyManualScheduleChange(input, res.entries, {
      employeeId: 1,
      date: "2026-12-09",
      status: "WORKING",
      assignedAllocations: [
        { brandId: 1, processId: 1, shiftWindow: "MORNING" },
        { brandId: 1, processId: 2, shiftWindow: "EVENING" },
      ],
    });
    expect(
      forced.validation.conflicts.some(
        (c) => c.category === "OVERLAPPING_RESPONSIBILITIES" && c.date === "2026-12-09"
      )
    ).toBe(true);
  });

  it("12. Weekly-off allocation respects maxConsecutiveDays <= 6", () => {
    const input = makeBaseInput({
      employees: [
        { id: 1, employeeCode: "E-1", name: "Primary", email: "p@t.io", role: "Specialist", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [0], shiftPreference: "GENERAL", isActive: true },
        { id: 2, employeeCode: "E-2", name: "Backup", email: "b@t.io", role: "Floater", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [2], shiftPreference: "GENERAL", isActive: true },
      ],
      brandProcessRules: [
        { id: 1, brandId: 1, processId: 1, operatingCalendarType: "365_DAYS", customOperatingDays: [0,1,2,3,4,5,6], minStaffRequired: 1, daySpecificMinStaff: {}, shiftWindow: "GENERAL", isActive: true },
      ],
      assignments: [
        { id: 1, employeeId: 1, brandId: 1, processId: 1, assignmentRole: "PRIMARY", allocationWeight: 100, isPrimaryBrandOwner: true },
        { id: 2, employeeId: 2, brandId: 1, processId: 1, assignmentRole: "BACKUP", allocationWeight: 25, isPrimaryBrandOwner: false },
      ],
    });
    const res = generateMonthlyRoster(input);
    expect(res.criticalConflicts).toBe(0);
    expect(res.conflicts.filter((c) => c.category === "WEEKLY_OFF_VIOLATION")).toHaveLength(0);
  });

  it("13, 14, 15, 16, 17. Unavailability -> Conflict Detection -> Backup Recommendation -> Manual Reassignment -> Localized Regeneration", () => {
    const input = makeBaseInput({
      employees: [
        { id: 1, employeeCode: "E-1", name: "Neha Verma", email: "n@t.io", role: "Dedicated Specialist", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [0], shiftPreference: "GENERAL", isActive: true },
        { id: 2, employeeCode: "E-2", name: "Priya Nair", email: "p@t.io", role: "Pod Lead", podId: 1, weeklyOffCount: 1, maxConsecutiveDays: 6, preferredWeeklyOffDays: [0], shiftPreference: "GENERAL", isActive: true },
      ],
      assignments: [
        { id: 1, employeeId: 1, brandId: 1, processId: 1, assignmentRole: "PRIMARY", allocationWeight: 100, isPrimaryBrandOwner: true },
        { id: 2, employeeId: 1, brandId: 1, processId: 2, assignmentRole: "PRIMARY", allocationWeight: 100, isPrimaryBrandOwner: true },
        // Priya is qualified on process 1 & 2 on another brand (not assigned to brand 1 yet, so she is a backup candidate!)
        { id: 3, employeeId: 2, brandId: 99, processId: 1, assignmentRole: "BACKUP", allocationWeight: 25, isPrimaryBrandOwner: false },
        { id: 4, employeeId: 2, brandId: 99, processId: 2, assignmentRole: "BACKUP", allocationWeight: 25, isPrimaryBrandOwner: false },
      ],
    });

    const initial = generateMonthlyRoster(input);
    expect(initial.isValid).toBe(true);
    expect(initial.coverage.coveragePercent).toBe(100);

    // Step A: Mark Neha unavailable on Wednesday 2026-12-16
    const updatedInput: SchedulingInput = {
      ...input,
      availability: [{ employeeId: 1, date: "2026-12-16", status: "UNAVAILABLE", reason: "Medical emergency" }],
    };
    const afterUnavail = applyManualScheduleChange(updatedInput, initial.entries, {
      employeeId: 1,
      date: "2026-12-16",
      status: "UNAVAILABLE",
      reason: "Medical emergency",
    });

    expect(afterUnavail.validation.isValid).toBe(false);
    expect(afterUnavail.validation.criticalConflicts).toBeGreaterThanOrEqual(2);
    const gapConflicts = afterUnavail.validation.conflicts.filter(
      (c) => c.date === "2026-12-16" && c.severity === "CRITICAL"
    );
    expect(gapConflicts[0].recommendedBackups.length).toBeGreaterThan(0);
    expect(gapConflicts[0].recommendedBackups[0].employeeId).toBe(2);

    // Step B: Reassign recommended backup Priya Nair to both gaps on 2026-12-16
    const afterP1 = assignBackupToGap(updatedInput, afterUnavail.entries, {
      backupEmployeeId: 2,
      date: "2026-12-16",
      brandId: 1,
      processId: 1,
      reason: "Backup coverage for Neha",
    });
    const afterP2 = assignBackupToGap(updatedInput, afterP1.entries, {
      backupEmployeeId: 2,
      date: "2026-12-16",
      brandId: 1,
      processId: 2,
      reason: "Backup coverage for Neha",
    });

    expect(afterP2.validation.isValid).toBe(true);
    expect(afterP2.validation.criticalConflicts).toBe(0);
    expect(afterP2.validation.coverage.coveragePercent).toBe(100);

    // Step C: Restore availability and run localized regeneration on 2026-12-16
    const restoredInput: SchedulingInput = { ...input, availability: [] };
    const clearManual = applyManualScheduleChange(restoredInput, afterP2.entries, {
      employeeId: 1,
      date: "2026-12-16",
      status: "UNAVAILABLE",
    });
    // Mark non-override so regenerate restores
    clearManual.entries.find((e) => e.employeeId === 1 && e.date === "2026-12-16")!.isManualOverride = false;
    const regen = regenerateAffectedDates(restoredInput, clearManual.entries, ["2026-12-16"]);
    expect(regen.validation.isValid).toBe(true);
  });

  it("18. Database Integration: blocks publishing invalid roster and allows publishing after resolution", { timeout: 30000 }, async () => {
    const { db, client } = await createInMemoryTestDb();
    try {
      await seedDatabase(db, false);
      const { roster } = await generateAndSaveRoster(db, 2026, 12, "Test Runner");
      expect(roster.status).toBe("VALIDATED");
      expect(roster.criticalConflicts).toBe(0);

      // Find Neha Verma (EMP-202, Kaya Botanicals single-resource owner)
      const allEmps = await db.query.employees.findMany();
      const neha = allEmps.find((e) => e.employeeCode === "EMP-202")!;

      // Mark Neha unavailable on Wednesday 2026-12-16
      const afterBreak = await applyManualChangeInDb(db, roster.id, {
        employeeId: neha.id,
        date: "2026-12-16",
        status: "UNAVAILABLE",
        reason: "Sick day",
      });
      expect(afterBreak.roster.status).toBe("CONFLICTS_FOUND");
      expect(afterBreak.roster.criticalConflicts).toBeGreaterThan(0);

      // Attempting to publish MUST fail
      await expect(publishRosterInDb(db, roster.id)).rejects.toThrow(/Cannot publish invalid roster/);

      // Resolve all critical conflicts using top recommended backups
      for (const conflict of afterBreak.validation.conflicts.filter((c) => c.severity === "CRITICAL")) {
        if (conflict.brandId && conflict.processId && conflict.recommendedBackups.length > 0) {
          await assignBackupInDb(db, roster.id, {
            backupEmployeeId: conflict.recommendedBackups[0].employeeId,
            date: conflict.date,
            brandId: conflict.brandId,
            processId: conflict.processId,
            reason: "Automated test resolution",
          });
        }
      }

      const published = await publishRosterInDb(db, roster.id);
      expect(published.status).toBe("PUBLISHED");
      expect(published.criticalConflicts).toBe(0);
    } finally {
      await client.close();
    }
  });
});
