import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { plannedLeaves, employees } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const createLeaveSchema = z.object({
  employeeId: z.number().int().positive(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  leaveType: z.enum(["CASUAL", "SICK", "EARNED", "EMERGENCY"]).default("CASUAL"),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING"),
  reason: z.string().default(""),
  approvedBy: z.string().nullable().optional(),
});

const patchLeaveSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]),
  approvedBy: z.string().default("Operations Manager"),
});

export async function GET() {
  try {
    const db = await ensureSeeded();
    const [leaveList, empList] = await Promise.all([
      db.select().from(plannedLeaves),
      db.select().from(employees),
    ]);
    const empMap = new Map(empList.map((e) => [e.id, e]));

    const enriched = leaveList.map((l) => ({
      ...l,
      employeeName: empMap.get(l.employeeId)?.name || "",
      employeeCode: empMap.get(l.employeeId)?.employeeCode || "",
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
    const parsed = createLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const [created] = await db.insert(plannedLeaves).values(parsed.data).returning();
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const db = await ensureSeeded();
    const body = await req.json();
    const parsed = patchLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const [updated] = await db
      .update(plannedLeaves)
      .set({
        status: parsed.data.status,
        approvedBy: parsed.data.approvedBy,
      })
      .where(eq(plannedLeaves.id, parsed.data.id))
      .returning();

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
