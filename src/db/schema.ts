import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  real,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export type ShiftWindow = "MORNING" | "GENERAL" | "EVENING" | "FULL_DAY";
export type OperatingCalendarType =
  | "365_DAYS"
  | "EXCEPT_PUBLIC_HOLIDAYS"
  | "SUNDAYS_AND_HOLIDAYS_OFF"
  | "CUSTOM";
export type AssignmentRole = "PRIMARY" | "SHARED" | "BACKUP";
export type RosterEntryStatus =
  | "WORKING"
  | "WEEKLY_OFF"
  | "HOLIDAY"
  | "LEAVE"
  | "COMP_OFF"
  | "UNAVAILABLE";
export type ConflictSeverity = "CRITICAL" | "WARNING" | "INFO";
export type ConflictCategory =
  | "BRAND_NO_COVERAGE"
  | "PROCESS_UNDERSTAFFED"
  | "UNAVAILABLE_ASSIGNED"
  | "LEAVE_CONFLICT"
  | "OVERLAPPING_RESPONSIBILITIES"
  | "INSUFFICIENT_ALLOCATION"
  | "WEEKLY_OFF_VIOLATION"
  | "MULTI_BRAND_GAP"
  | "PREFERENCE_VIOLATION";

export interface AllocationSlot {
  brandId: number;
  processId: number;
  shiftWindow: ShiftWindow;
}

export interface BackupRecommendationItem {
  employeeId: number;
  employeeCode: string;
  name: string;
  podName: string;
  score: number;
  reason: string;
}

export const operationalPods = pgTable("operational_pods", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const employees = pgTable(
  "employees",
  {
    id: serial("id").primaryKey(),
    employeeCode: text("employee_code").notNull().unique(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    role: text("role").notNull().default("CX Specialist"),
    podId: integer("pod_id")
      .notNull()
      .references(() => operationalPods.id, { onDelete: "restrict" }),
    weeklyOffCount: integer("weekly_off_count").notNull().default(1),
    maxConsecutiveDays: integer("max_consecutive_days").notNull().default(6),
    preferredWeeklyOffDays: jsonb("preferred_weekly_off_days")
      .$type<number[]>()
      .notNull()
      .default([0]),
    shiftPreference: text("shift_preference")
      .$type<ShiftWindow>()
      .notNull()
      .default("GENERAL"),
    isActive: boolean("is_active").notNull().default(true),
    joinedDate: text("joined_date").notNull().default("2025-01-15"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("idx_employees_pod").on(table.podId)]
);

export const podLeads = pgTable(
  "pod_leads",
  {
    id: serial("id").primaryKey(),
    podId: integer("pod_id")
      .notNull()
      .references(() => operationalPods.id, { onDelete: "cascade" }),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(true),
    assignedAt: timestamp("assigned_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("uq_pod_leads_pod_emp").on(table.podId, table.employeeId)]
);

export const brands = pgTable("brands", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull().unique(),
  category: text("category").notNull().default("D2C Lifestyle"),
  tier: text("tier").notNull().default("GROWTH"), // ENTERPRISE | GROWTH | STANDARD
  operatingCalendarType: text("operating_calendar_type")
    .$type<OperatingCalendarType>()
    .notNull()
    .default("SUNDAYS_AND_HOLIDAYS_OFF"),
  customOperatingDays: jsonb("custom_operating_days")
    .$type<number[]>()
    .notNull()
    .default([1, 2, 3, 4, 5, 6]),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const processes = pgTable("processes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  defaultCalendarType: text("default_calendar_type")
    .$type<OperatingCalendarType>()
    .notNull()
    .default("SUNDAYS_AND_HOLIDAYS_OFF"),
  defaultMinStaff: integer("default_min_staff").notNull().default(1),
  priority: integer("priority").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const brandProcessRules = pgTable(
  "brand_process_rules",
  {
    id: serial("id").primaryKey(),
    brandId: integer("brand_id")
      .notNull()
      .references(() => brands.id, { onDelete: "cascade" }),
    processId: integer("process_id")
      .notNull()
      .references(() => processes.id, { onDelete: "cascade" }),
    operatingCalendarType: text("operating_calendar_type")
      .$type<OperatingCalendarType>()
      .notNull()
      .default("SUNDAYS_AND_HOLIDAYS_OFF"),
    customOperatingDays: jsonb("custom_operating_days")
      .$type<number[]>()
      .notNull()
      .default([1, 2, 3, 4, 5, 6]),
    minStaffRequired: integer("min_staff_required").notNull().default(1),
    daySpecificMinStaff: jsonb("day_specific_min_staff")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    shiftWindow: text("shift_window")
      .$type<ShiftWindow>()
      .notNull()
      .default("GENERAL"),
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => [
    uniqueIndex("uq_brand_process_rule").on(table.brandId, table.processId),
    index("idx_bpr_brand").on(table.brandId),
  ]
);

export const coverageRequirements = pgTable(
  "coverage_requirements",
  {
    id: serial("id").primaryKey(),
    brandProcessRuleId: integer("brand_process_rule_id")
      .notNull()
      .references(() => brandProcessRules.id, { onDelete: "cascade" }),
    dayOfWeek: integer("day_of_week"), // 0-6 nullable
    specificDate: text("specific_date"), // YYYY-MM-DD nullable
    minStaff: integer("min_staff").notNull().default(1),
    notes: text("notes").notNull().default(""),
  },
  (table) => [index("idx_cov_req_rule").on(table.brandProcessRuleId)]
);

export const employeeAssignments = pgTable(
  "employee_assignments",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    brandId: integer("brand_id")
      .notNull()
      .references(() => brands.id, { onDelete: "cascade" }),
    processId: integer("process_id")
      .notNull()
      .references(() => processes.id, { onDelete: "cascade" }),
    assignmentRole: text("assignment_role")
      .$type<AssignmentRole>()
      .notNull()
      .default("PRIMARY"),
    allocationWeight: integer("allocation_weight").notNull().default(100),
    isPrimaryBrandOwner: boolean("is_primary_brand_owner").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_emp_brand_process").on(
      table.employeeId,
      table.brandId,
      table.processId
    ),
    index("idx_emp_assign_emp").on(table.employeeId),
    index("idx_emp_assign_brand").on(table.brandId),
  ]
);

export const employeeAvailability = pgTable(
  "employee_availability",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD
    status: text("status").notNull().default("UNAVAILABLE"), // AVAILABLE | UNAVAILABLE | PARTIAL
    reason: text("reason").notNull().default(""),
    updatedBy: text("updated_by").notNull().default("Operations Manager"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_emp_avail_date").on(table.employeeId, table.date),
    index("idx_emp_avail_date").on(table.date),
  ]
);

export const weeklyOffs = pgTable(
  "weekly_offs",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    dayOfWeek: integer("day_of_week").notNull(), // 0=Sun ... 6=Sat
    isPreferred: boolean("is_preferred").notNull().default(true),
    isFixed: boolean("is_fixed").notNull().default(false),
    effectiveFrom: text("effective_from").notNull().default("2025-01-01"),
  },
  (table) => [
    uniqueIndex("uq_weekly_off_emp_day").on(table.employeeId, table.dayOfWeek),
  ]
);

export const publicHolidays = pgTable("public_holidays", {
  id: serial("id").primaryKey(),
  date: text("date").notNull().unique(), // YYYY-MM-DD
  name: text("name").notNull(),
  region: text("region").notNull().default("National"),
  isOptional: boolean("is_optional").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const plannedLeaves = pgTable(
  "planned_leaves",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    leaveType: text("leave_type").notNull().default("CASUAL"), // CASUAL | SICK | EARNED | EMERGENCY
    status: text("status").notNull().default("PENDING"), // PENDING | APPROVED | REJECTED
    reason: text("reason").notNull().default(""),
    approvedBy: text("approved_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("idx_leaves_emp").on(table.employeeId)]
);

export const compOffs = pgTable(
  "comp_offs",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    earnedDate: text("earned_date").notNull(),
    compOffDate: text("comp_off_date").notNull(),
    status: text("status").notNull().default("APPROVED"), // PENDING | APPROVED | USED | REJECTED
    reason: text("reason").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("idx_compoff_emp").on(table.employeeId)]
);

export const rosters = pgTable(
  "rosters",
  {
    id: serial("id").primaryKey(),
    month: integer("month").notNull(),
    year: integer("year").notNull(),
    version: integer("version").notNull().default(1),
    name: text("name").notNull(),
    status: text("status").notNull().default("DRAFT"), // DRAFT | VALIDATED | CONFLICTS_FOUND | PUBLISHED | ARCHIVED
    coveragePercent: real("coverage_percent").notNull().default(0),
    totalConflicts: integer("total_conflicts").notNull().default(0),
    criticalConflicts: integer("critical_conflicts").notNull().default(0),
    softScore: real("soft_score").notNull().default(0),
    generatedAt: timestamp("generated_at").defaultNow().notNull(),
    publishedAt: timestamp("published_at"),
    createdBy: text("created_by").notNull().default("Operations Manager"),
    notes: text("notes").notNull().default(""),
  },
  (table) => [index("idx_rosters_month_year").on(table.year, table.month)]
);

export const rosterEntries = pgTable(
  "roster_entries",
  {
    id: serial("id").primaryKey(),
    rosterId: integer("roster_id")
      .notNull()
      .references(() => rosters.id, { onDelete: "cascade" }),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD
    status: text("status").$type<RosterEntryStatus>().notNull().default("WORKING"),
    brandId: integer("brand_id").references(() => brands.id, {
      onDelete: "set null",
    }),
    processId: integer("process_id").references(() => processes.id, {
      onDelete: "set null",
    }),
    assignedAllocations: jsonb("assigned_allocations")
      .$type<AllocationSlot[]>()
      .notNull()
      .default([]),
    isManualOverride: boolean("is_manual_override").notNull().default(false),
    overrideReason: text("override_reason").notNull().default(""),
    notes: text("notes").notNull().default(""),
  },
  (table) => [
    uniqueIndex("uq_roster_emp_date").on(
      table.rosterId,
      table.employeeId,
      table.date
    ),
    index("idx_roster_entries_roster").on(table.rosterId),
    index("idx_roster_entries_date").on(table.date),
  ]
);

export const schedulingConflicts = pgTable(
  "scheduling_conflicts",
  {
    id: serial("id").primaryKey(),
    rosterId: integer("roster_id")
      .notNull()
      .references(() => rosters.id, { onDelete: "cascade" }),
    severity: text("severity").$type<ConflictSeverity>().notNull(),
    category: text("category").$type<ConflictCategory>().notNull(),
    date: text("date").notNull(),
    employeeId: integer("employee_id").references(() => employees.id, {
      onDelete: "set null",
    }),
    brandId: integer("brand_id").references(() => brands.id, {
      onDelete: "set null",
    }),
    processId: integer("process_id").references(() => processes.id, {
      onDelete: "set null",
    }),
    explanation: text("explanation").notNull(),
    suggestedResolution: text("suggested_resolution").notNull(),
    recommendedBackups: jsonb("recommended_backups")
      .$type<BackupRecommendationItem[]>()
      .notNull()
      .default([]),
    isResolved: boolean("is_resolved").notNull().default(false),
    resolvedAt: timestamp("resolved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_conflicts_roster").on(table.rosterId),
    index("idx_conflicts_date").on(table.date),
  ]
);

export const rosterAuditLogs = pgTable(
  "roster_audit_logs",
  {
    id: serial("id").primaryKey(),
    rosterId: integer("roster_id").references(() => rosters.id, {
      onDelete: "cascade",
    }),
    action: text("action").notNull(),
    actor: text("actor").notNull().default("Operations Manager"),
    summary: text("summary").notNull(),
    beforeState: jsonb("before_state").$type<Record<string, unknown> | null>(),
    afterState: jsonb("after_state").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("idx_audit_roster").on(table.rosterId)]
);
