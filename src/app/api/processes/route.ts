import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { processes, brandProcessRules, employeeAssignments, brands, employees } from "@/db/schema";
import { z } from "zod";

const createProcessSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  description: z.string().default(""),
  defaultCalendarType: z
    .enum(["365_DAYS", "EXCEPT_PUBLIC_HOLIDAYS", "SUNDAYS_AND_HOLIDAYS_OFF", "CUSTOM"])
    .default("SUNDAYS_AND_HOLIDAYS_OFF"),
  defaultMinStaff: z.number().int().min(1).default(1),
  priority: z.number().int().min(1).max(10).default(1),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [procList, ruleList, assignList, brandList, empList] = await Promise.all([
      db.select().from(processes),
      db.select().from(brandProcessRules),
      db.select().from(employeeAssignments),
      db.select().from(brands),
      db.select().from(employees),
    ]);

    const brandMap = new Map(brandList.map((b) => [b.id, b]));
    const empMap = new Map(empList.map((e) => [e.id, e]));

    const enriched = procList.map((proc) => {
      const pRules = ruleList
        .filter((r) => r.processId === proc.id)
        .map((r) => ({
          ...r,
          brandName: brandMap.get(r.brandId)?.name || "",
          brandCode: brandMap.get(r.brandId)?.code || "",
        }));

      const pAssigns = assignList
        .filter((a) => a.processId === proc.id)
        .map((a) => ({
          ...a,
          employeeName: empMap.get(a.employeeId)?.name || "",
          employeeCode: empMap.get(a.employeeId)?.employeeCode || "",
          brandName: brandMap.get(a.brandId)?.name || "",
        }));

      return {
        ...proc,
        brandRules: pRules,
        assignments: pAssigns,
        brandCount: new Set(pRules.map((r) => r.brandId)).size,
        resourceCount: new Set(pAssigns.map((a) => a.employeeId)).size,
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
    const parsed = createProcessSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const [created] = await db.insert(processes).values(parsed.data).returning();
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
