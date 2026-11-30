import { count } from "drizzle-orm";
import type { AppDatabase } from "./index";
import {
  brands,
  brandProcessRules,
  compOffs,
  coverageRequirements,
  employeeAssignments,
  employeeAvailability,
  employees,
  operationalPods,
  plannedLeaves,
  podLeads,
  processes,
  publicHolidays,
  rosterAuditLogs,
  rosterEntries,
  rosters,
  schedulingConflicts,
  weeklyOffs,
} from "./schema";
import { generateAndSaveRoster } from "@/lib/services/rosterService";

export async function ensureSeeded(db: AppDatabase): Promise<boolean> {
  const existing = await db.select({ total: count() }).from(operationalPods);
  if ((existing[0]?.total ?? 0) > 0) {
    return false;
  }
  await seedDatabase(db, false);
  return true;
}

export async function seedDatabase(
  db: AppDatabase,
  resetExisting = true
): Promise<{
  pods: number;
  employees: number;
  brands: number;
  processes: number;
  rosterId: number;
}> {
  if (resetExisting) {
    await db.delete(rosterAuditLogs);
    await db.delete(schedulingConflicts);
    await db.delete(rosterEntries);
    await db.delete(rosters);
    await db.delete(compOffs);
    await db.delete(plannedLeaves);
    await db.delete(publicHolidays);
    await db.delete(weeklyOffs);
    await db.delete(employeeAvailability);
    await db.delete(employeeAssignments);
    await db.delete(coverageRequirements);
    await db.delete(brandProcessRules);
    await db.delete(processes);
    await db.delete(brands);
    await db.delete(podLeads);
    await db.delete(employees);
    await db.delete(operationalPods);
  }

  // 1. Operational Pods (4)
  const insertedPods = await db
    .insert(operationalPods)
    .values([
      {
        code: "POD-ALPHA",
        name: "Pod Alpha — Apparel & Lifestyle",
        description:
          "Manages high-velocity D2C fashion, apparel, and lifestyle brands.",
      },
      {
        code: "POD-BETA",
        name: "Pod Beta — Beauty & Personal Care",
        description:
          "Handles skincare, cosmetics, and personal care retention & CS.",
      },
      {
        code: "POD-GAMMA",
        name: "Pod Gamma — Health & Nutrition",
        description:
          "Covers wellness, supplements, and 365-day healthcare D2C support.",
      },
      {
        code: "POD-DELTA",
        name: "Pod Delta — Electronics & Home",
        description:
          "Specializes in consumer electronics, home D2C, and NDR escalations.",
      },
    ])
    .returning();

  const podByCode = new Map(insertedPods.map((p) => [p.code, p.id]));

  // 2. Processes (5+)
  const insertedProcesses = await db
    .insert(processes)
    .values([
      {
        code: "CS",
        name: "Customer Support",
        description:
          "Inbound omnichannel customer support (tickets, chat, voice, order queries).",
        defaultCalendarType: "365_DAYS",
        defaultMinStaff: 1,
        priority: 1,
      },
      {
        code: "ACC",
        name: "Abandoned Cart Conversions",
        description:
          "Proactive outbound conversion outreach for high-intent abandoned checkouts.",
        defaultCalendarType: "EXCEPT_PUBLIC_HOLIDAYS",
        defaultMinStaff: 1,
        priority: 2,
      },
      {
        code: "RET",
        name: "Retention",
        description:
          "Repeat-purchase campaigns, subscription saves, and VIP loyalty care.",
        defaultCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        defaultMinStaff: 1,
        priority: 3,
      },
      {
        code: "NDR",
        name: "Non-Delivery Report",
        description:
          "Courier coordination, address verification, and RTO reduction workflows.",
        defaultCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        defaultMinStaff: 1,
        priority: 4,
      },
      {
        code: "OPS",
        name: "Marketplace & Escalations",
        description:
          "Additional brand operations, SLA escalations, and marketplace QA.",
        defaultCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        defaultMinStaff: 1,
        priority: 5,
      },
    ])
    .returning();

  const procByCode = new Map(insertedProcesses.map((p) => [p.code, p.id]));

  // 3. Employees (34 active employees across 4 pods)
  const employeeSpecs = [
    // Pod Alpha (9)
    { code: "EMP-101", name: "Aarav Mehta", pod: "POD-ALPHA", role: "Pod Lead", off: [0], shift: "GENERAL" as const },
    { code: "EMP-102", name: "Kavya Sharma", pod: "POD-ALPHA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-103", name: "Meera Krishnan", pod: "POD-ALPHA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-104", name: "Aditya Kulkarni", pod: "POD-ALPHA", role: "CS Specialist", off: [2], shift: "MORNING" as const },
    { code: "EMP-105", name: "Pooja Bhatia", pod: "POD-ALPHA", role: "Conversion Specialist", off: [3], shift: "GENERAL" as const },
    { code: "EMP-106", name: "Harshvardhan Tiwari", pod: "POD-ALPHA", role: "NDR Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-107", name: "Rhea Sengupta", pod: "POD-ALPHA", role: "CX Floater", off: [1], shift: "GENERAL" as const },
    { code: "EMP-108", name: "Nikhil Joshi", pod: "POD-ALPHA", role: "CX Floater", off: [4], shift: "MORNING" as const },
    { code: "EMP-109", name: "Simran Gill", pod: "POD-ALPHA", role: "Retention Specialist", off: [0], shift: "GENERAL" as const },

    // Pod Beta (9)
    { code: "EMP-201", name: "Priya Nair", pod: "POD-BETA", role: "Pod Lead", off: [0], shift: "GENERAL" as const },
    { code: "EMP-202", name: "Neha Verma", pod: "POD-BETA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-203", name: "Ritu Joshi", pod: "POD-BETA", role: "Dedicated Brand Specialist", off: [3], shift: "GENERAL" as const },
    { code: "EMP-204", name: "Tanvi Deshmukh", pod: "POD-BETA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-205", name: "Ananya Iyer", pod: "POD-BETA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-206", name: "Sanya Kapoor", pod: "POD-BETA", role: "CX Floater", off: [1], shift: "GENERAL" as const },
    { code: "EMP-207", name: "Devika Menon", pod: "POD-BETA", role: "CX Floater", off: [5], shift: "GENERAL" as const },
    { code: "EMP-208", name: "Kunal Bansal", pod: "POD-BETA", role: "ACC Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-209", name: "Shruti Hegde", pod: "POD-BETA", role: "Retention Specialist", off: [0], shift: "GENERAL" as const },

    // Pod Gamma (8)
    { code: "EMP-301", name: "Rohan Kapoor", pod: "POD-GAMMA", role: "Pod Lead", off: [0], shift: "GENERAL" as const },
    { code: "EMP-302", name: "Arjun Nair", pod: "POD-GAMMA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-303", name: "Vikram Malhotra", pod: "POD-GAMMA", role: "Dedicated Brand Specialist", off: [2], shift: "GENERAL" as const },
    { code: "EMP-304", name: "Kabir Bedi", pod: "POD-GAMMA", role: "Dedicated Brand Specialist", off: [4], shift: "GENERAL" as const },
    { code: "EMP-305", name: "Ishita Bose", pod: "POD-GAMMA", role: "Senior CX Specialist", off: [1], shift: "GENERAL" as const },
    { code: "EMP-306", name: "Pranav Menon", pod: "POD-GAMMA", role: "CX Specialist", off: [3], shift: "GENERAL" as const },
    { code: "EMP-307", name: "Divya Chauhan", pod: "POD-GAMMA", role: "CX Specialist", off: [5], shift: "GENERAL" as const },
    { code: "EMP-308", name: "Manish Pandey", pod: "POD-GAMMA", role: "CX Floater", off: [6], shift: "GENERAL" as const },

    // Pod Delta (8)
    { code: "EMP-401", name: "Sneha Kulkarni", pod: "POD-DELTA", role: "Pod Lead", off: [0], shift: "GENERAL" as const },
    { code: "EMP-402", name: "Siddharth Rao", pod: "POD-DELTA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-403", name: "Varun Chatterjee", pod: "POD-DELTA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-404", name: "Nandini Pillai", pod: "POD-DELTA", role: "Dedicated Brand Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-405", name: "Gaurav Saxena", pod: "POD-DELTA", role: "CX Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-406", name: "Tara Rajagopal", pod: "POD-DELTA", role: "Conversion & NDR Specialist", off: [0], shift: "GENERAL" as const },
    { code: "EMP-407", name: "Yashwant Deshpande", pod: "POD-DELTA", role: "CX Floater", off: [2], shift: "GENERAL" as const },
    { code: "EMP-408", name: "Aisha Qureshi", pod: "POD-DELTA", role: "CX Floater", off: [4], shift: "GENERAL" as const },
  ];

  const insertedEmployees = await db
    .insert(employees)
    .values(
      employeeSpecs.map((e) => ({
        employeeCode: e.code,
        name: e.name,
        email: `${e.name.toLowerCase().replace(/[^a-z]+/g, ".")}@rosterops.io`,
        role: e.role,
        podId: podByCode.get(e.pod)!,
        weeklyOffCount: 1,
        maxConsecutiveDays: 6,
        preferredWeeklyOffDays: e.off,
        shiftPreference: e.shift,
        isActive: true,
        joinedDate: "2025-03-01",
      }))
    )
    .returning();

  const empByCode = new Map(insertedEmployees.map((e) => [e.employeeCode, e.id]));

  // Weekly offs table entries matching preferred off days
  await db.insert(weeklyOffs).values(
    employeeSpecs.map((e) => ({
      employeeId: empByCode.get(e.code)!,
      dayOfWeek: e.off[0],
      isPreferred: true,
      isFixed: false,
      effectiveFrom: "2025-03-01",
    }))
  );

  // Pod Leads (4)
  await db.insert(podLeads).values([
    { podId: podByCode.get("POD-ALPHA")!, employeeId: empByCode.get("EMP-101")!, isPrimary: true },
    { podId: podByCode.get("POD-BETA")!, employeeId: empByCode.get("EMP-201")!, isPrimary: true },
    { podId: podByCode.get("POD-GAMMA")!, employeeId: empByCode.get("EMP-301")!, isPrimary: true },
    { podId: podByCode.get("POD-DELTA")!, employeeId: empByCode.get("EMP-401")!, isPrimary: true },
  ]);

  // 4. Brands (15 total: 12 single-resource = 80%, 3 multi-resource = 20%)
  const brandSpecs = [
    // 12 Single-Resource Brands
    { code: "KAYA", name: "Kaya Botanicals", category: "Beauty & Skincare", tier: "GROWTH", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "URBN", name: "UrbanThread Co", category: "Apparel & Fashion", tier: "GROWTH", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "DRAP", name: "DrapeCraft Studio", category: "Apparel & Ethnic", tier: "STANDARD", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "SOLS", name: "Solstice Skin", category: "Beauty & Skincare", tier: "GROWTH", cal: "EXCEPT_PUBLIC_HOLIDAYS" as const },
    { code: "GLOW", name: "GlowCraft Labs", category: "Cosmetics", tier: "STANDARD", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "MINT", name: "Mint & Clay", category: "Home & Lifestyle", tier: "STANDARD", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "VEDA", name: "Veda Naturals", category: "Ayurveda & Wellness", tier: "GROWTH", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "TERR", name: "TerraRoast Coffee", category: "Food & Beverage", tier: "GROWTH", cal: "EXCEPT_PUBLIC_HOLIDAYS" as const },
    { code: "PURE", name: "PureSip Hydration", category: "Wellness & Hydration", tier: "GROWTH", cal: "365_DAYS" as const },
    { code: "PEAK", name: "PeakPulse Gear", category: "Sports Electronics", tier: "GROWTH", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "NORD", name: "NordicNest Home", category: "Home & Decor", tier: "STANDARD", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    { code: "VOLT", name: "VoltEdge Audio", category: "Consumer Audio", tier: "GROWTH", cal: "SUNDAYS_AND_HOLIDAYS_OFF" as const },
    // 3 Multi-Resource Brands
    { code: "VERV", name: "Verve Athletic", category: "Performance Apparel", tier: "ENTERPRISE", cal: "365_DAYS" as const },
    { code: "AURA", name: "Aura Organics", category: "Nutrition & Beauty", tier: "ENTERPRISE", cal: "365_DAYS" as const },
    { code: "LUMI", name: "Lumina Living", category: "Smart Home D2C", tier: "GROWTH", cal: "EXCEPT_PUBLIC_HOLIDAYS" as const },
  ];

  const insertedBrands = await db
    .insert(brands)
    .values(
      brandSpecs.map((b) => ({
        code: b.code,
        name: b.name,
        category: b.category,
        tier: b.tier,
        operatingCalendarType: b.cal,
        customOperatingDays: [1, 2, 3, 4, 5, 6],
        isActive: true,
        notes: `${b.category} D2C brand (${b.tier} tier)`,
      }))
    )
    .returning();

  const brandByCode = new Map(insertedBrands.map((b) => [b.code, b.id]));

  // 5. Brand Process Rules
  const ruleDefs: Array<{
    brand: string;
    process: string;
    cal: "365_DAYS" | "EXCEPT_PUBLIC_HOLIDAYS" | "SUNDAYS_AND_HOLIDAYS_OFF";
    minStaff: number;
    shift: "MORNING" | "GENERAL" | "EVENING";
    dayOverrides?: Record<string, number>;
  }> = [
    // Single-resource brands (each owner handles all processes of their brand)
    { brand: "KAYA", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "KAYA", process: "ACC", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "URBN", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "URBN", process: "NDR", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "DRAP", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "DRAP", process: "NDR", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "SOLS", process: "CS", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },
    { brand: "SOLS", process: "ACC", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },

    { brand: "GLOW", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "GLOW", process: "ACC", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "GLOW", process: "NDR", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "MINT", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "MINT", process: "ACC", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "MINT", process: "RET", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "VEDA", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "VEDA", process: "RET", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "TERR", process: "CS", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },
    { brand: "TERR", process: "RET", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "PURE", process: "CS", cal: "365_DAYS", minStaff: 1, shift: "GENERAL" },
    { brand: "PURE", process: "ACC", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },

    { brand: "PEAK", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "PEAK", process: "NDR", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "NORD", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "NORD", process: "RET", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    { brand: "VOLT", process: "CS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "VOLT", process: "NDR", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    // Multi-resource Brand 1: Verve Athletic (different processes handled by separate staff + different calendars!)
    { brand: "VERV", process: "CS", cal: "365_DAYS", minStaff: 1, shift: "MORNING" },
    { brand: "VERV", process: "ACC", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },
    { brand: "VERV", process: "NDR", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    // Multi-resource Brand 2: Aura Organics (overlapping/shared CS minStaff=2 + separate ACC/RET/OPS)
    { brand: "AURA", process: "CS", cal: "365_DAYS", minStaff: 2, shift: "GENERAL" },
    { brand: "AURA", process: "ACC", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },
    { brand: "AURA", process: "RET", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
    { brand: "AURA", process: "OPS", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },

    // Multi-resource Brand 3: Lumina Living (2 employees split CS/RET and ACC/NDR)
    { brand: "LUMI", process: "CS", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },
    { brand: "LUMI", process: "ACC", cal: "EXCEPT_PUBLIC_HOLIDAYS", minStaff: 1, shift: "GENERAL" },
    { brand: "LUMI", process: "NDR", cal: "SUNDAYS_AND_HOLIDAYS_OFF", minStaff: 1, shift: "GENERAL" },
  ];

  const insertedRules = await db
    .insert(brandProcessRules)
    .values(
      ruleDefs.map((r) => ({
        brandId: brandByCode.get(r.brand)!,
        processId: procByCode.get(r.process)!,
        operatingCalendarType: r.cal,
        customOperatingDays: [1, 2, 3, 4, 5, 6],
        minStaffRequired: r.minStaff,
        daySpecificMinStaff: r.dayOverrides ?? {},
        shiftWindow: r.shift,
        isActive: true,
      }))
    )
    .returning();

  // Add a Friday peak coverage override on Verve CS (or Aura ACC) for realism -> let's keep Aura CS 2 staff on all days and add coverageRequirements note
  const auraCsRule = insertedRules.find(
    (r) =>
      r.brandId === brandByCode.get("AURA") &&
      r.processId === procByCode.get("CS")
  );
  if (auraCsRule) {
    await db.insert(coverageRequirements).values([
      {
        brandProcessRuleId: auraCsRule.id,
        dayOfWeek: 0,
        specificDate: null,
        minStaff: 2,
        notes: "Sunday 2-agent minimum SLA for Aura Organics CS",
      },
    ]);
  }

  // 6. Employee Assignments
  const assignDefs: Array<{
    emp: string;
    brand: string;
    process: string;
    role: "PRIMARY" | "SHARED" | "BACKUP";
    owner?: boolean;
  }> = [
    // 12 Dedicated Single-Resource Brand Owners
    { emp: "EMP-202", brand: "KAYA", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-202", brand: "KAYA", process: "ACC", role: "PRIMARY", owner: true },

    { emp: "EMP-102", brand: "URBN", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-102", brand: "URBN", process: "NDR", role: "PRIMARY", owner: true },

    { emp: "EMP-103", brand: "DRAP", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-103", brand: "DRAP", process: "NDR", role: "PRIMARY", owner: true },

    // Solstice Skin: Primary Ritu Joshi + Floater Sanya Kapoor backup for Ritu's weekly off
    { emp: "EMP-203", brand: "SOLS", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-203", brand: "SOLS", process: "ACC", role: "PRIMARY", owner: true },
    { emp: "EMP-206", brand: "SOLS", process: "CS", role: "BACKUP" },
    { emp: "EMP-206", brand: "SOLS", process: "ACC", role: "BACKUP" },

    { emp: "EMP-204", brand: "GLOW", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-204", brand: "GLOW", process: "ACC", role: "PRIMARY", owner: true },
    { emp: "EMP-204", brand: "GLOW", process: "NDR", role: "PRIMARY", owner: true },

    { emp: "EMP-205", brand: "MINT", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-205", brand: "MINT", process: "ACC", role: "PRIMARY", owner: true },
    { emp: "EMP-205", brand: "MINT", process: "RET", role: "PRIMARY", owner: true },

    { emp: "EMP-302", brand: "VEDA", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-302", brand: "VEDA", process: "RET", role: "PRIMARY", owner: true },

    // TerraRoast Coffee: Primary Vikram + Floater Manish Pandey backup
    { emp: "EMP-303", brand: "TERR", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-303", brand: "TERR", process: "RET", role: "PRIMARY", owner: true },
    { emp: "EMP-308", brand: "TERR", process: "CS", role: "BACKUP" },

    // PureSip Hydration (365 days): Primary Kabir + Floater Manish Pandey backup
    { emp: "EMP-304", brand: "PURE", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-304", brand: "PURE", process: "ACC", role: "PRIMARY", owner: true },
    { emp: "EMP-308", brand: "PURE", process: "CS", role: "BACKUP" },
    { emp: "EMP-308", brand: "PURE", process: "ACC", role: "BACKUP" },

    { emp: "EMP-402", brand: "PEAK", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-402", brand: "PEAK", process: "NDR", role: "PRIMARY", owner: true },

    { emp: "EMP-403", brand: "NORD", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-403", brand: "NORD", process: "RET", role: "PRIMARY", owner: true },

    { emp: "EMP-404", brand: "VOLT", process: "CS", role: "PRIMARY", owner: true },
    { emp: "EMP-404", brand: "VOLT", process: "NDR", role: "PRIMARY", owner: true },

    // Multi-Resource Brand 1: Verve Athletic (Separate processes + backup floaters for 365-day & Mon-Sat coverage)
    { emp: "EMP-104", brand: "VERV", process: "CS", role: "PRIMARY" },
    { emp: "EMP-108", brand: "VERV", process: "CS", role: "BACKUP" },
    { emp: "EMP-105", brand: "VERV", process: "ACC", role: "PRIMARY" },
    { emp: "EMP-107", brand: "VERV", process: "ACC", role: "BACKUP" },
    { emp: "EMP-106", brand: "VERV", process: "NDR", role: "PRIMARY" },

    // Multi-Resource Brand 2: Aura Organics (Shared CS min 2 + separate ACC/RET/OPS)
    { emp: "EMP-305", brand: "AURA", process: "CS", role: "SHARED" },
    { emp: "EMP-306", brand: "AURA", process: "CS", role: "SHARED" },
    { emp: "EMP-307", brand: "AURA", process: "CS", role: "SHARED" },
    { emp: "EMP-308", brand: "AURA", process: "CS", role: "BACKUP" },
    { emp: "EMP-306", brand: "AURA", process: "ACC", role: "SHARED" },
    { emp: "EMP-307", brand: "AURA", process: "ACC", role: "SHARED" },
    { emp: "EMP-305", brand: "AURA", process: "RET", role: "PRIMARY" },
    { emp: "EMP-301", brand: "AURA", process: "RET", role: "BACKUP" },
    { emp: "EMP-301", brand: "AURA", process: "OPS", role: "PRIMARY" },

    // Multi-Resource Brand 3: Lumina Living (2 primary employees + backup floaters)
    { emp: "EMP-405", brand: "LUMI", process: "CS", role: "PRIMARY" },
    { emp: "EMP-407", brand: "LUMI", process: "CS", role: "BACKUP" },
    { emp: "EMP-406", brand: "LUMI", process: "ACC", role: "PRIMARY" },
    { emp: "EMP-406", brand: "LUMI", process: "NDR", role: "PRIMARY" },
    { emp: "EMP-408", brand: "LUMI", process: "ACC", role: "BACKUP" },

    // Additional cross-brand process qualifications for floaters & specialists (shows multi-brand / multi-process capability)
    { emp: "EMP-107", brand: "URBN", process: "CS", role: "BACKUP" },
    { emp: "EMP-109", brand: "DRAP", process: "CS", role: "BACKUP" },
    { emp: "EMP-207", brand: "KAYA", process: "CS", role: "BACKUP" },
    { emp: "EMP-208", brand: "GLOW", process: "ACC", role: "BACKUP" },
    { emp: "EMP-209", brand: "MINT", process: "RET", role: "BACKUP" },
    { emp: "EMP-407", brand: "PEAK", process: "CS", role: "BACKUP" },
    { emp: "EMP-408", brand: "VOLT", process: "NDR", role: "BACKUP" },
  ];

  // Note: For the assessment demo ("mark an employee who manages all processes for a single-resource brand unavailable"),
  // notice that `VEDA` (Arjun Nair), `DRAP` (Meera Krishnan), `NORD` (Varun Chatterjee) have NO pre-assigned backup on `NDR`/`RET`,
  // AND `KAYA` (Neha Verma) has only `EMP-207` on CS (not ACC)! So if you mark Neha Verma (Kaya Botanicals) unavailable on a Wednesday,
  // Kaya Botanicals ACC immediately has 0 coverage and CS has an understaffed/gap alert, with Pod Beta floaters (Priya Nair, Devika Menon, Kunal Bansal) recommended as backups!
  await db.insert(employeeAssignments).values(
    assignDefs.map((a) => ({
      employeeId: empByCode.get(a.emp)!,
      brandId: brandByCode.get(a.brand)!,
      processId: procByCode.get(a.process)!,
      assignmentRole: a.role,
      allocationWeight: a.role === "PRIMARY" ? 100 : a.role === "SHARED" ? 50 : 25,
      isPrimaryBrandOwner: Boolean(a.owner),
    }))
  );

  // 7. Public Holidays (Nov 2026 - Jan 2027)
  await db.insert(publicHolidays).values([
    { date: "2026-11-09", name: "Govardhan Puja", region: "National", isOptional: false },
    { date: "2026-11-24", name: "Guru Nanak Jayanti", region: "National", isOptional: false },
    { date: "2026-12-25", name: "Christmas Day", region: "National", isOptional: false },
    { date: "2027-01-01", name: "New Year's Day", region: "National", isOptional: false },
    { date: "2027-01-26", name: "Republic Day", region: "National", isOptional: false },
  ]);

  // 8. Planned Leaves & Comp-Offs (realistic, while keeping Dec 2026 baseline 100% coverable via backups!)
  await db.insert(plannedLeaves).values([
    {
      employeeId: empByCode.get("EMP-203")!, // Ritu Joshi (Solstice Skin - has backup Sanya Kapoor!)
      startDate: "2026-12-10",
      endDate: "2026-12-11",
      leaveType: "CASUAL",
      status: "APPROVED",
      reason: "Family wedding travel",
      approvedBy: "Priya Nair",
    },
    {
      employeeId: empByCode.get("EMP-305")!, // Ishita Bose (Aura CS/RET - shared CS team)
      startDate: "2026-12-14",
      endDate: "2026-12-15",
      leaveType: "EARNED",
      status: "APPROVED",
      reason: "Year-end planned leave",
      approvedBy: "Rohan Kapoor",
    },
    {
      employeeId: empByCode.get("EMP-104")!, // Aditya Kulkarni (Verve CS - has backup Nikhil Joshi!)
      startDate: "2026-12-18",
      endDate: "2026-12-18",
      leaveType: "CASUAL",
      status: "APPROVED",
      reason: "Personal appointment",
      approvedBy: "Aarav Mehta",
    },
    {
      employeeId: empByCode.get("EMP-402")!, // Siddharth Rao (PeakPulse Gear)
      startDate: "2026-12-28",
      endDate: "2026-12-29",
      leaveType: "EARNED",
      status: "PENDING",
      reason: "Year-end break request (pending backup confirmation)",
      approvedBy: null,
    },
  ]);

  await db.insert(compOffs).values([
    {
      employeeId: empByCode.get("EMP-304")!, // Kabir Bedi (PureSip - has backup Manish Pandey!)
      earnedDate: "2026-11-24",
      compOffDate: "2026-12-08",
      status: "APPROVED",
      reason: "Worked Guru Nanak Jayanti for PureSip 365-day support",
    },
    {
      employeeId: empByCode.get("EMP-105")!, // Pooja Bhatia (Verve ACC - has backup Rhea Sengupta!)
      earnedDate: "2026-11-29",
      compOffDate: "2026-12-16",
      status: "APPROVED",
      reason: "Weekend Black Friday conversion surge support",
    },
  ]);

  // 9. Generate an initial validated monthly roster for December 2026 so reviewers see live data immediately
  const { roster } = await generateAndSaveRoster(
    db,
    2026,
    12,
    "System Initializer"
  );

  return {
    pods: insertedPods.length,
    employees: insertedEmployees.length,
    brands: insertedBrands.length,
    processes: insertedProcesses.length,
    rosterId: roster.id,
  };
}
