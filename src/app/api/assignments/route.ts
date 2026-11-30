import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { employeeAssignments, employees, brands, processes } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const createAssignmentSchema = z.object({
  employeeId: z.number().int().positive(),
  brandId: z.number().int().positive(),
  processId: z.number().int().positive(),
  assignmentRole: z.enum(["PRIMARY", "SHARED", "BACKUP"]).default("PRIMARY"),
  allocationWeight: z.number().int().min(10).max(100).default(100),
  isPrimaryBrandOwner: z.boolean().default(false),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [assignList, empList, brandList, procList] = await Promise.all([
      db.select().from(employeeAssignments),
      db.select().from(employees),
      db.select().from(brands),
      db.select().from(processes),
    ]);

    const empMap = new Map(empList.map((e) => [e.id, e]));
    const brandMap = new Map(brandList.map((b) => [b.id, b]));
    const procMap = new Map(procList.map((p) => [p.id, p]));

    const enriched = assignList.map((a) => ({
      ...a,
      employeeName: empMap.get(a.employeeId)?.name || "",
      employeeCode: empMap.get(a.employeeId)?.employeeCode || "",
      brandName: brandMap.get(a.brandId)?.name || "",
      brandCode: brandMap.get(a.brandId)?.code || "",
      processName: procMap.get(a.processId)?.name || "",
      processCode: procMap.get(a.processId)?.code || "",
    }));

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = createAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const [created] = await db
      .insert(employeeAssignments)
      .values(parsed.data)
      .returning();

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const id = Number(req.nextUrl.searchParams.get("id"));
    if (isNaN(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    await db.delete(employeeAssignments).where(eq(employeeAssignments.id, id));
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
