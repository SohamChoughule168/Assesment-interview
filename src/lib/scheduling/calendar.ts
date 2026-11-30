import type { AllocationSlot, ShiftWindow } from "@/db/schema";
import type {
  BrandInput,
  BrandProcessRuleInput,
  CoverageRequirementInput,
  HolidayInput,
} from "./types";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getDatesInMonth(year: number, month: number): string[] {
  const count = getDaysInMonth(year, month);
  const dates: string[] = [];
  for (let d = 1; d <= count; d++) {
    dates.push(formatDate(year, month, d));
  }
  return dates;
}

export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun .. 6=Sat
}

export function getDayName(dayOfWeek: number): string {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dayOfWeek] ?? "Day";
}

/**
 * Groups dates in a month into Monday-to-Sunday calendar week buckets.
 */
export function groupDatesIntoWeeks(dates: string[]): string[][] {
  const weeks: string[][] = [];
  let current: string[] = [];
  for (const date of dates) {
    const dow = getDayOfWeek(date);
    if (dow === 1 && current.length > 0) {
      weeks.push(current);
      current = [];
    }
    current.push(date);
  }
  if (current.length > 0) {
    weeks.push(current);
  }
  return weeks;
}

export function buildHolidaySet(holidays: HolidayInput[]): Map<string, HolidayInput> {
  const map = new Map<string, HolidayInput>();
  for (const h of holidays) {
    if (!h.isOptional) {
      map.set(h.date, h);
    }
  }
  return map;
}

export function isRuleOperatingOnDate(
  rule: BrandProcessRuleInput,
  brand: BrandInput,
  date: string,
  holidayMap: Map<string, HolidayInput>
): boolean {
  if (!rule.isActive || !brand.isActive) return false;

  const calendarType = rule.operatingCalendarType || brand.operatingCalendarType;
  const dow = getDayOfWeek(date);
  const isHoliday = holidayMap.has(date);

  switch (calendarType) {
    case "365_DAYS":
      return true;
    case "EXCEPT_PUBLIC_HOLIDAYS":
      return !isHoliday;
    case "SUNDAYS_AND_HOLIDAYS_OFF":
      return dow !== 0 && !isHoliday;
    case "CUSTOM": {
      const allowedDays =
        rule.customOperatingDays && rule.customOperatingDays.length > 0
          ? rule.customOperatingDays
          : brand.customOperatingDays;
      return allowedDays.includes(dow) && !isHoliday;
    }
    default:
      return dow !== 0 && !isHoliday;
  }
}

export function getRequiredStaffForDate(
  rule: BrandProcessRuleInput,
  coverageRequirements: CoverageRequirementInput[],
  date: string
): number {
  const specificOverride = coverageRequirements.find(
    (cr) => cr.brandProcessRuleId === rule.id && cr.specificDate === date
  );
  if (specificOverride) return Math.max(0, specificOverride.minStaff);

  const dow = getDayOfWeek(date);
  const dowOverride = coverageRequirements.find(
    (cr) =>
      cr.brandProcessRuleId === rule.id &&
      cr.specificDate === null &&
      cr.dayOfWeek === dow
  );
  if (dowOverride) return Math.max(0, dowOverride.minStaff);

  if (
    rule.daySpecificMinStaff &&
    Object.prototype.hasOwnProperty.call(rule.daySpecificMinStaff, String(dow))
  ) {
    const val = Number(rule.daySpecificMinStaff[String(dow)]);
    if (!Number.isNaN(val)) return Math.max(0, val);
  }

  return Math.max(1, rule.minStaffRequired);
}

/**
 * Checks whether an employee can take a new allocation slot alongside existing slots on the same day.
 * - MORNING and EVENING on the same day are incompatible shifts.
 * - Single-resource brand owners may cover all processes of their brand in the same shift window.
 * - Covering more than 2 distinct brands simultaneously on a single day is treated as overlapping overload.
 */
export function areAllocationsCompatible(
  existing: AllocationSlot[],
  candidate: AllocationSlot,
  maxDistinctBrandsPerDay = 2
): { compatible: boolean; reason?: string } {
  if (
    existing.some(
      (s) =>
        s.brandId === candidate.brandId && s.processId === candidate.processId
    )
  ) {
    return { compatible: true };
  }

  for (const slot of existing) {
    if (
      (slot.shiftWindow === "MORNING" && candidate.shiftWindow === "EVENING") ||
      (slot.shiftWindow === "EVENING" && candidate.shiftWindow === "MORNING")
    ) {
      return {
        compatible: false,
        reason: `Incompatible shift windows (${slot.shiftWindow} vs ${candidate.shiftWindow})`,
      };
    }
  }

  const distinctBrands = new Set(existing.map((s) => s.brandId));
  distinctBrands.add(candidate.brandId);
  if (distinctBrands.size > maxDistinctBrandsPerDay) {
    return {
      compatible: false,
      reason: `Exceeds max simultaneous brands per day (${distinctBrands.size} > ${maxDistinctBrandsPerDay})`,
    };
  }

  return { compatible: true };
}

export function isShiftPreferred(
  employeeShift: ShiftWindow,
  ruleShift: ShiftWindow
): boolean {
  if (employeeShift === "GENERAL" || ruleShift === "GENERAL" || ruleShift === "FULL_DAY") {
    return true;
  }
  return employeeShift === ruleShift;
}
