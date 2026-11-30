import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { employees, weeklyOffs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const updateEmployeeSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  role: z.string().optional(),
  podId: z.number().int().positive().optional(),
  weeklyOffCount: z.number().int().min(1).max(3).optional(),
  maxConsecutiveDays: z.number().int().min(1).max(14).optional(),
  preferredWeeklyOffDays: z.array(z.number().int().min(0).max(6)).optional(),
  shiftPreference: z.enum(["MORNING", "GENERAL", "EVENING", "FULL_DAY"]).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const empId = Number(id);
    if (isNaN(empId)) {
      return NextResponse.json({ error: "Invalid employee ID" }, { status: 400 });
    }

    const body = await req.json();
    const parsed = updateEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const [updated] = await db
      .update(employees)
      .set(parsed.data)
      .where(eq(employees.id, empId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    if (parsed.data.preferredWeeklyOffDays) {
      await db.delete(weeklyOffs).where(eq(weeklyOffs.employeeId, empId));
      for (const dow of parsed.data.preferredWeeklyOffDays) {
        await db.insert(weeklyOffs).values({
          employeeId: empId,
          dayOfWeek: dow,
          isPreferred: true,
          isFixed: false,
        });
      }
    }

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const empId = Number(id);
    if (isNaN(empId)) {
      return NextResponse.json({ error: "Invalid employee ID" }, { status: 400 });
    }

    const [deleted] = await db
      .delete(employees)
      .where(eq(employees.id, empId))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: empId });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
