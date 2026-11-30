import type { BackupRecommendationItem, ShiftWindow } from "@/db/schema";
import { areAllocationsCompatible } from "./calendar";
import type { GeneratedRosterEntry, SchedulingInput } from "./types";

export interface BackupContext {
  date: string;
  brandId: number;
  processId: number;
  shiftWindow: ShiftWindow;
  input: SchedulingInput;
  entriesByEmpDate: Map<string, GeneratedRosterEntry>;
  datesInMonth: string[];
}

export function isEmployeeBlockedOnDate(
  employeeId: number,
  date: string,
  input: SchedulingInput
): { blocked: boolean; reason?: string } {
  const avail = input.availability.find(
    (a) => a.employeeId === employeeId && a.date === date
  );
  if (avail && avail.status === "UNAVAILABLE") {
    return { blocked: true, reason: avail.reason || "Marked unavailable" };
  }

  const leave = input.leaves.find(
    (l) =>
      l.employeeId === employeeId &&
      l.status === "APPROVED" &&
      l.startDate <= date &&
      l.endDate >= date
  );
  if (leave) {
    return { blocked: true, reason: `On approved ${leave.leaveType} leave` };
  }

  const compOff = input.compOffs.find(
    (c) =>
      c.employeeId === employeeId &&
      (c.status === "APPROVED" || c.status === "USED") &&
      c.compOffDate === date
  );
  if (compOff) {
    return { blocked: true, reason: "On approved comp-off" };
  }

  return { blocked: false };
}

function wouldExceedConsecutiveDays(
  employeeId: number,
  date: string,
  maxConsecutive: number,
  datesInMonth: string[],
  entriesByEmpDate: Map<string, GeneratedRosterEntry>
): boolean {
  const idx = datesInMonth.indexOf(date);
  if (idx === -1) return false;

  let streak = 1;
  for (let i = idx - 1; i >= 0; i--) {
    const e = entriesByEmpDate.get(`${employeeId}:${datesInMonth[i]}`);
    if (e && e.status === "WORKING") streak++;
    else break;
  }
  for (let i = idx + 1; i < datesInMonth.length; i++) {
    const e = entriesByEmpDate.get(`${employeeId}:${datesInMonth[i]}`);
    if (e && e.status === "WORKING") streak++;
    else break;
  }
  return streak > maxConsecutive;
}

export function recommendBackupResources(
  ctx: BackupContext,
  limit = 5
): BackupRecommendationItem[] {
  const { date, brandId, processId, shiftWindow, input, entriesByEmpDate, datesInMonth } =
    ctx;

  const podMap = new Map(input.pods.map((p) => [p.id, p]));
  const processMap = new Map(input.processes.map((p) => [p.id, p]));
  const brandAssigns = input.assignments.filter((a) => a.brandId === brandId);
  const brandPodIds = new Set<number>();
  for (const ba of brandAssigns) {
    const emp = input.employees.find((e) => e.id === ba.employeeId);
    if (emp) brandPodIds.add(emp.podId);
  }

  const recommendations: BackupRecommendationItem[] = [];

  for (const emp of input.employees) {
    if (!emp.isActive) continue;

    const blockCheck = isEmployeeBlockedOnDate(emp.id, date, input);
    if (blockCheck.blocked) continue;

    const entry = entriesByEmpDate.get(`${emp.id}:${date}`);
    if (
      entry &&
      (entry.status === "LEAVE" ||
        entry.status === "COMP_OFF" ||
        entry.status === "UNAVAILABLE")
    ) {
      continue;
    }

    const existingSlots = entry?.status === "WORKING" ? entry.assignedAllocations : [];
    // Skip if already covering this exact brand+process on this date
    if (
      existingSlots.some(
        (s) => s.brandId === brandId && s.processId === processId
      )
    ) {
      continue;
    }

    const compat = areAllocationsCompatible(existingSlots, {
      brandId,
      processId,
      shiftWindow,
    });
    if (!compat.compatible) continue;

    if (
      (!entry || entry.status !== "WORKING") &&
      wouldExceedConsecutiveDays(
        emp.id,
        date,
        emp.maxConsecutiveDays,
        datesInMonth,
        entriesByEmpDate
      )
    ) {
      continue;
    }

    let score = 10;
    const reasons: string[] = [];

    const exactAssign = input.assignments.find(
      (a) =>
        a.employeeId === emp.id &&
        a.brandId === brandId &&
        a.processId === processId
    );
    const sameBrandAssign = input.assignments.some(
      (a) => a.employeeId === emp.id && a.brandId === brandId
    );
    const sameProcessAssign = input.assignments.some(
      (a) => a.employeeId === emp.id && a.processId === processId
    );

    if (exactAssign) {
      score += 45;
      reasons.push(`Assigned (${exactAssign.assignmentRole}) to this brand & process`);
    } else if (sameBrandAssign) {
      score += 35;
      reasons.push("Familiar with this brand");
    }

    if (sameProcessAssign) {
      score += 30;
      const procName = processMap.get(processId)?.code || "process";
      reasons.push(`Qualified in ${procName}`);
    }

    if (brandPodIds.has(emp.podId)) {
      score += 20;
      reasons.push(`Same pod (${podMap.get(emp.podId)?.name || "Pod"})`);
    }

    const isLeadOrFloater =
      emp.role.toLowerCase().includes("lead") ||
      emp.role.toLowerCase().includes("floater");
    if (isLeadOrFloater) {
      score += 12;
      reasons.push(emp.role);
    }

    // Workload check
    let monthlyWorkingDays = 0;
    for (const d of datesInMonth) {
      const e = entriesByEmpDate.get(`${emp.id}:${d}`);
      if (e?.status === "WORKING") monthlyWorkingDays++;
    }

    if (!entry || entry.status === "HOLIDAY") {
      score += 22;
      reasons.push("Open capacity on this date");
    } else if (entry.status === "WEEKLY_OFF") {
      score += 5;
      reasons.push("On weekly off (can swap off-day if needed)");
    } else if (entry.status === "WORKING") {
      if (existingSlots.length === 0) {
        score += 25;
        reasons.push("On standby / unassigned");
      } else {
        score += 12;
        reasons.push(
          `Active on ${existingSlots.length} slot(s) (${monthlyWorkingDays}d/mo)`
        );
      }
    }

    // Penalize heavy load slightly
    score -= Math.floor(monthlyWorkingDays / 5);

    if (reasons.length === 0) {
      reasons.push("Available active employee");
    }

    recommendations.push({
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      name: emp.name,
      podName: podMap.get(emp.podId)?.name || `Pod ${emp.podId}`,
      score: Math.max(1, score),
      reason: reasons.slice(0, 3).join(" • "),
    });
  }

  return recommendations
    .sort((a, b) => b.score - a.score || a.employeeId - b.employeeId)
    .slice(0, limit);
}
