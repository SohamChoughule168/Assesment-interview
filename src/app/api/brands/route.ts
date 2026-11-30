import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import {
  brands,
  brandProcessRules,
  employeeAssignments,
  employees,
  processes,
} from "@/db/schema";
import { z } from "zod";

const createBrandSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  category: z.string().default("D2C Lifestyle"),
  tier: z.enum(["ENTERPRISE", "GROWTH", "STANDARD"]).default("GROWTH"),
  operatingCalendarType: z
    .enum(["365_DAYS", "EXCEPT_PUBLIC_HOLIDAYS", "SUNDAYS_AND_HOLIDAYS_OFF", "CUSTOM"])
    .default("SUNDAYS_AND_HOLIDAYS_OFF"),
  customOperatingDays: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5, 6]),
  notes: z.string().default(""),
  rules: z
    .array(
      z.object({
        processId: z.number().int().positive(),
        operatingCalendarType: z
          .enum(["365_DAYS", "EXCEPT_PUBLIC_HOLIDAYS", "SUNDAYS_AND_HOLIDAYS_OFF", "CUSTOM"])
          .default("SUNDAYS_AND_HOLIDAYS_OFF"),
        minStaffRequired: z.number().int().min(1).default(1),
        shiftWindow: z.enum(["MORNING", "GENERAL", "EVENING", "FULL_DAY"]).default("GENERAL"),
      })
    )
    .optional(),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [brandList, ruleList, assignList, empList, procList] = await Promise.all([
      db.select().from(brands),
      db.select().from(brandProcessRules),
      db.select().from(employeeAssignments),
      db.select().from(employees),
      db.select().from(processes),
    ]);

    const empMap = new Map(empList.map((e) => [e.id, e]));
    const procMap = new Map(procList.map((p) => [p.id, p]));

    const enriched = brandList.map((brand) => {
      const bRules = ruleList
        .filter((r) => r.brandId === brand.id)
        .map((r) => ({
          ...r,
          processName: procMap.get(r.processId)?.name || "",
          processCode: procMap.get(r.processId)?.code || "",
        }));

      const bAssigns = assignList
        .filter((a) => a.brandId === brand.id)
        .map((a) => ({
          ...a,
          employeeName: empMap.get(a.employeeId)?.name || "",
          employeeCode: empMap.get(a.employeeId)?.employeeCode || "",
          processName: procMap.get(a.processId)?.name || "",
          processCode: procMap.get(a.processId)?.code || "",
        }));

      const uniqueNonBackup = new Set(
        bAssigns.filter((a) => a.assignmentRole !== "BACKUP").map((a) => a.employeeId)
      );

      return {
        ...brand,
        rules: bRules,
        assignments: bAssigns,
        staffingModel: uniqueNonBackup.size <= 1 ? "SINGLE_RESOURCE" : "MULTI_RESOURCE",
        assignedEmployeeCount: uniqueNonBackup.size,
      };
    });

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = createBrandSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { rules, ...brandFields } = parsed.data;
    const [created] = await db.insert(brands).values(brandFields).returning();

    if (rules && rules.length > 0) {
      await db.insert(brandProcessRules).values(
        rules.map((r) => ({
          brandId: created.id,
          processId: r.processId,
          operatingCalendarType: r.operatingCalendarType,
          minStaffRequired: r.minStaffRequired,
          shiftWindow: r.shiftWindow,
        }))
      );
    }

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
