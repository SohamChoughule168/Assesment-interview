import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/db/scheduler-loader";
import { processes } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const updateProcessSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional(),
  defaultCalendarType: z
    .enum(["365_DAYS", "EXCEPT_PUBLIC_HOLIDAYS", "SUNDAYS_AND_HOLIDAYS_OFF", "CUSTOM"])
    .optional(),
  defaultMinStaff: z.number().int().min(1).optional(),
  priority: z.number().int().min(1).max(10).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await ensureSeeded();
    const { id } = await params;
    const processId = Number(id);
    if (isNaN(processId)) {
      return NextResponse.json({ error: "Invalid process ID" }, { status: 400 });
    }

    const body = await req.json();
    const parsed = updateProcessSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const [updated] = await db
      .update(processes)
      .set(parsed.data)
      .where(eq(processes.id, processId))
      .returning();
    if (!updated) {
      return NextResponse.json({ error: "Process not found" }, { status: 404 });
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
    const processId = Number(id);
    if (isNaN(processId)) {
      return NextResponse.json({ error: "Invalid process ID" }, { status: 400 });
    }
    const [deleted] = await db
      .delete(processes)
      .where(eq(processes.id, processId))
      .returning();
    if (!deleted) {
      return NextResponse.json({ error: "Process not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true, id: processId });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
