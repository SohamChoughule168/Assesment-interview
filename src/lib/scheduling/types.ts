import type {
  AllocationSlot,
  AssignmentRole,
  BackupRecommendationItem,
  ConflictCategory,
  ConflictSeverity,
  OperatingCalendarType,
  RosterEntryStatus,
  ShiftWindow,
} from "@/db/schema";

export interface PodInput {
  id: number;
  code: string;
  name: string;
}

export interface EmployeeInput {
  id: number;
  employeeCode: string;
  name: string;
  email: string;
  role: string;
  podId: number;
  weeklyOffCount: number;
  maxConsecutiveDays: number;
  preferredWeeklyOffDays: number[];
  shiftPreference: ShiftWindow;
  isActive: boolean;
}

export interface BrandInput {
  id: number;
  code: string;
  name: string;
  tier: string;
  operatingCalendarType: OperatingCalendarType;
  customOperatingDays: number[];
  isActive: boolean;
}

export interface ProcessInput {
  id: number;
  code: string;
  name: string;
  defaultCalendarType: OperatingCalendarType;
  defaultMinStaff: number;
  priority: number;
}

export interface BrandProcessRuleInput {
  id: number;
  brandId: number;
  processId: number;
  operatingCalendarType: OperatingCalendarType;
  customOperatingDays: number[];
  minStaffRequired: number;
  daySpecificMinStaff: Record<string, number>;
  shiftWindow: ShiftWindow;
  isActive: boolean;
}

export interface CoverageRequirementInput {
  id: number;
  brandProcessRuleId: number;
  dayOfWeek: number | null;
  specificDate: string | null;
  minStaff: number;
}

export interface AssignmentInput {
  id: number;
  employeeId: number;
  brandId: number;
  processId: number;
  assignmentRole: AssignmentRole;
  allocationWeight: number;
  isPrimaryBrandOwner: boolean;
}

export interface AvailabilityInput {
  employeeId: number;
  date: string;
  status: "AVAILABLE" | "UNAVAILABLE" | "PARTIAL";
  reason: string;
}

export interface WeeklyOffInput {
  employeeId: number;
  dayOfWeek: number;
  isPreferred: boolean;
  isFixed: boolean;
}

export interface HolidayInput {
  date: string;
  name: string;
  isOptional: boolean;
}

export interface LeaveInput {
  id: number;
  employeeId: number;
  startDate: string;
  endDate: string;
  leaveType: string;
  status: string;
}

export interface CompOffInput {
  id: number;
  employeeId: number;
  earnedDate: string;
  compOffDate: string;
  status: string;
}

export interface SchedulingInput {
  month: number; // 1-12
  year: number;
  pods: PodInput[];
  employees: EmployeeInput[];
  brands: BrandInput[];
  processes: ProcessInput[];
  brandProcessRules: BrandProcessRuleInput[];
  coverageRequirements: CoverageRequirementInput[];
  assignments: AssignmentInput[];
  availability: AvailabilityInput[];
  weeklyOffs: WeeklyOffInput[];
  holidays: HolidayInput[];
  leaves: LeaveInput[];
  compOffs: CompOffInput[];
}

export interface GeneratedRosterEntry {
  employeeId: number;
  date: string;
  status: RosterEntryStatus;
  brandId: number | null;
  processId: number | null;
  assignedAllocations: AllocationSlot[];
  isManualOverride: boolean;
  overrideReason: string;
  notes: string;
}

export interface DetectedConflict {
  severity: ConflictSeverity;
  category: ConflictCategory;
  date: string;
  employeeId: number | null;
  brandId: number | null;
  processId: number | null;
  explanation: string;
  suggestedResolution: string;
  recommendedBackups: BackupRecommendationItem[];
}

export interface DemandSlot {
  date: string;
  brandId: number;
  processId: number;
  ruleId: number;
  shiftWindow: ShiftWindow;
  requiredStaff: number;
}

export interface CoverageSummary {
  totalRequiredSlots: number;
  totalCoveredSlots: number;
  coveragePercent: number;
  dailyCoverage: Array<{
    date: string;
    required: number;
    covered: number;
    percent: number;
  }>;
}

export interface SchedulingResult {
  month: number;
  year: number;
  entries: GeneratedRosterEntry[];
  conflicts: DetectedConflict[];
  coverage: CoverageSummary;
  softScore: number;
  isValid: boolean; // true only if criticalConflicts === 0
  criticalConflicts: number;
  warningConflicts: number;
}
